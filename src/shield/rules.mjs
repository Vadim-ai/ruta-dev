// Ruta Privacy Shield v0.9 — Zero-Dependency Detection Rules (Browser & Node.js)
// Priority-ordered, syntax-safe rules for Secrets, PII, Internal Infra, Custom Terms & High Entropy.

export function luhnValid(digits) {
  const clean = digits.replace(/\D/g, '');
  if (clean.length < 13 || clean.length > 19) return false;
  if (/^(\d)\1+$/.test(clean)) return false;
  let sum = 0;
  let alt = false;
  for (let i = clean.length - 1; i >= 0; i--) {
    let n = clean.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function shannonEntropy(str) {
  if (!str || str.length < 2) return 0;
  const freq = new Map();
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    freq.set(ch, (freq.get(ch) || 0) + 1);
  }
  let ent = 0;
  const len = str.length;
  for (const count of freq.values()) {
    const p = count / len;
    ent -= p * Math.log2(p);
  }
  return ent;
}

export function isReadableBase64(str) {
  if (!str || str.length < 16 || str.length % 4 !== 0) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(str)) return false;
  try {
    let decoded = '';
    if (typeof atob === 'function') {
      const bin = atob(str);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } else if (typeof Buffer !== 'undefined') {
      decoded = Buffer.from(str, 'base64').toString('utf8');
    } else {
      return false;
    }
    if (!decoded || decoded.length < 10) return false;
    // Must be printable text containing spaces/words (typical encoded log phrase, not random binary key)
    const printable = /^[\p{L}\p{N}\s.,:;!?'"()\[\]{}\-_/@#+=*%&]+$/u.test(decoded);
    const hasSpace = /\s/.test(decoded.trim());
    return printable && hasSpace;
  } catch {
    return false;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_EMAIL_DOMAINS = new Set(['example.com', 'example.org', 'example.net', 'redacted.local', 'test.local']);
const SAFE_IPS = new Set(['127.0.0.1', '0.0.0.0', '255.255.255.255']);
const SAFE_URL_HOSTS = new Set([
  'example.com', 'example.org', 'example.net', 'localhost', '127.0.0.1',
  'www.w3.org', 'w3.org', 'schemas.openxmlformats.org', 'schemas.microsoft.com',
  'purl.org', 'ns.adobe.com', 'dublincore.org',
]);

export const BUILTIN_RULES = [
  // 1. PEM Private Keys
  {
    id: 'pem_key',
    category: 'SECRET',
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  },
  // 2. Database Connection URIs (mask user:pass@host, preserve scheme & port/db)
  {
    id: 'db_uri',
    category: 'DB_URL',
    regex: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp):\/\/([^\s'"`<>@]+@[^\s'"`<>/:]+)/gi,
    group: 1,
  },
  // 3. Well-known Cloud / AI / Payment / SCM API Keys
  {
    id: 'api_key',
    category: 'SECRET',
    regex: /\b(?:sk-proj-[A-Za-z0-9_-]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{20,}|sk_live_[A-Za-z0-9]{16,}|rk_live_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|npm_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[0-9A-Za-z-]{16,}|\d{8,10}:[A-Za-z0-9_-]{35})\b/g,
  },
  // 4. JWT Tokens
  {
    id: 'jwt',
    category: 'SECRET',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
  // 5. Bearer Auth Tokens
  {
    id: 'bearer',
    category: 'SECRET',
    regex: /\bBearer\s+([A-Za-z0-9._~+/=-]{16,})/g,
    group: 1,
  },
  // 6. .env / Config Secret Assignments (mask ONLY the value, keep variable/key name intact!)
  {
    id: 'env_secret',
    category: 'SECRET',
    regex: /\b[A-Z0-9_]*(?:API_KEY|SECRET_KEY|SECRET|ACCESS_TOKEN|AUTH_TOKEN|REFRESH_TOKEN|PASSWORD|PASSWD|PRIVATE_KEY|WEBHOOK_SECRET|DB_PASS|CLIENT_SECRET)\b\s*[:=]\s*['"]?([^\s'"`#,;}{]{8,})['"]?/gi,
    group: 1,
    validate: (val) => !/^(?:process\.env|os\.getenv|env\.get|your_|changeme|placeholder|\{\{|__RUTA_)/i.test(val),
  },
  // 7. Emails (PII)
  {
    id: 'email',
    category: 'EMAIL',
    regex: /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g,
    validate: (full, match) => !SAFE_EMAIL_DOMAINS.has((match[1] || '').toLowerCase()),
  },
  // 8. Bank Cards (Luhn-validated to eliminate false positives on IDs)
  {
    id: 'card',
    category: 'CARD',
    regex: /\b(?:\d[ -]*?){13,19}\b/g,
    validate: (val) => {
      const digits = val.replace(/\D/g, '');
      return digits.length >= 13 && digits.length <= 19 && luhnValid(digits);
    },
  },
  // 9. Phone Numbers (international +44 7700 900123, +7 (999) 123-45-67, RU 8 (999) 000-00-00, compact 79990000000 / 89990000000)
  {
    id: 'phone',
    category: 'PHONE',
    regex: /(?<!\w)(?:\+\d{1,3}[\s.-]?(?:\(\d{2,5}\)|\d{2,5})(?:[\s.-]?\d{2,4}){1,3}|8[\s.-]?\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}|(?:7|8)9\d{9})(?!\w)/g,
    validate: (val) => {
      const digits = val.replace(/\D/g, '');
      return digits.length >= 10 && digits.length <= 15;
    },
  },
  // 10. IPv4 Addresses (excluding localhost / 0.0.0.0)
  {
    id: 'ipv4',
    category: 'IP',
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
    validate: (val) => !SAFE_IPS.has(val) && !val.startsWith('192.0.2.'),
  },
  // 10b. IPv6 Addresses (full & compressed, excluding ::1 localhost)
  {
    id: 'ipv6',
    category: 'IP',
    regex: /(?<![A-Fa-f0-9:])(?:(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,7}:(?:[0-9A-Fa-f]{1,4}:){0,6}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,7}:|::(?:[0-9A-Fa-f]{1,4}:){0,6}[0-9A-Fa-f]{1,4})(?![A-Fa-f0-9:])/g,
    validate: (val) => val !== '::1' && !val.toLowerCase().startsWith('2001:db8::'),
  },
  // 10c. Russian & Generic ID Documents (SNILS, SSN, Passport, INN, OMS policy)
  {
    id: 'doc_id',
    category: 'DOC',
    regex: /\b\d{3}-\d{3}-\d{3}[\s-]\d{2}\b|\b\d{3}-\d{2}-\d{4}\b/g,
  },
  {
    id: 'doc_id',
    category: 'DOC',
    regex: /(?:паспорт|серия|инн|сни?лс|омс|полис|passport|ssn|tin|inn)\s*[:№#-]?\s*([A-ZА-Я0-9]{2,4}[\s-]?\d{2,6}(?:[\s-]\d{4,6})?)/gi,
    group: 1,
  },
  // 10d. Dates of Birth (labeled RU/EN)
  {
    id: 'dob',
    category: 'DOB',
    regex: /(?:дата\s+рождения|д\.?\s*р\.?|род\.|birth[_\s-]?date|dob|date\s+of\s+birth)\s*[:=]?\s*['"]?(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})['"]?/gi,
    group: 1,
  },
  // 10e. Medical Context / PHI (labeled diagnosis, complaints, ICD-10, treatment)
  {
    id: 'medical',
    category: 'MEDICAL',
    regex: /(?:диагноз|жалобы|анамнез|лечение|назначение|мкб-?10|пациент|diagnosis|icd-?10|symptoms|prescription)\s*[:=]\s*([^\n;]{3,140})/gi,
    group: 1,
  },
  // 10f. Full Names (ФИО — 3-word Cyrillic with patronymic OR labeled ФИО/Full Name)
  {
    id: 'person',
    category: 'PERSON',
    regex: /(?:ФИО|фио|Клиент|клиент|Получатель|получатель|Full[_\s-]?Name|full[_\s-]?name|Client|Customer)\s*[:=]\s*([А-ЯЁA-Z][а-яёa-z-]+(?:\s+[А-ЯЁA-Z][а-яёa-z.-]+){1,2})|(?<![А-ЯЁа-яёA-Za-z0-9_])[А-ЯЁ][а-яё-]{1,24}\s+[А-ЯЁ][а-яё-]{1,24}\s+[А-ЯЁ][а-яё-]{2,24}(?:ович|евич|ич|овна|евна|ична)(?![А-ЯЁа-яёA-Za-z0-9_])/g,
    group: 1,
  },
  // 10g. Postal / Street Addresses (RU & EN)
  {
    id: 'address',
    category: 'ADDRESS',
    regex: /(?:адрес|проживает|address)\s*[:=]\s*([^\n;]{6,140})|(?<![А-ЯЁа-яёA-Za-z0-9_])(?:г\.\s*[А-ЯЁ][а-яё-]+,\s*)?(?:ул\.|улица|пр-?т|проспект|пер\.|переулок|ш\.|шоссе|б-р|бульвар)\s+[А-ЯЁа-яё0-9.-]+(?:,\s*(?:д\.|дом|корп\.|стр\.|кв\.|оф\.)\s*[0-9А-Яа-я/-]+)+/gi,
    group: 1,
  },
  // 11. Internal Corporate Domains & Work Environments (dev/stage/test/qa/jira/confluence/crm/gitlab/admin/portal...)
  {
    id: 'internal_domain',
    category: 'DOMAIN',
    regex: /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:corp|internal|local|lan|intranet)\b/gi,
    validate: (val) => !val.toLowerCase().endsWith('redacted.local'),
  },
  {
    id: 'url',
    category: 'URL',
    regex: /\bhttps?:\/\/([a-z0-9.-]+(?::\d+)?)([^\s'"`<>)\]]*)/gi,
    validate: (full, match) => {
      const host = (match[1] || '').split(':')[0].toLowerCase();
      if (!host || SAFE_URL_HOSTS.has(host)) return false;
      if (host.endsWith('.openxmlformats.org') || host.endsWith('.w3.org') || host.endsWith('.redacted.local')) return false;
      return true;
    },
  },
  {
    id: 'work_env',
    category: 'DOMAIN',
    regex: /\b(?:dev|stage|staging|test|qa|uat|preprod|prod|stand|sandbox|jira|confluence|wiki|gitlab|bitbucket|jenkins|grafana|kibana|sentry|crm|erp|admin|portal|vpn|lk|backoffice|api|auth|sso)[a-z0-9-]*\.[a-z0-9.-]+\.[a-z]{2,12}\b/gi,
    validate: (val) => !val.toLowerCase().endsWith('.redacted.local') && !SAFE_URL_HOSTS.has(val.toLowerCase()),
  },
  // 11b. Legal Entities & Company Names (RU: ООО/АО/ПАО/ЗАО/ИП; EN: LLC/Ltd/Inc/GmbH)
  {
    id: 'company',
    category: 'COMPANY',
    regex: /(?<![А-ЯЁа-яёA-Za-z0-9_])(?:ООО|ОАО|ЗАО|ПАО|АО)\s*[«"„][^»"“\n]{2,60}[»"“]|(?<![А-ЯЁа-яёA-Za-z0-9_])ИП\s+[А-ЯЁ][а-яё-]{1,24}(?:\s+[А-ЯЁ][а-яё.-]{1,24}){1,2}|\b[A-Z][A-Za-z0-9&-]{1,30}(?:\s+[A-Z][A-Za-z0-9&-]{1,30}){0,2}\s+(?:LLC|Ltd\.?|Inc\.?|Corp\.?|GmbH)\b/g,
  },
  // 11c. Russian Business Requisites (ОГРН, КПП, БИК, р/с, к/с, Договор №)
  {
    id: 'bank_acc',
    category: 'DOC',
    regex: /(?:огрн|кпп|бик|р\/с|к\/с|расч[её]тный\s+сч[её]т|договор)\s*[:№#-]?\s*([0-9A-ZА-Я/-]{6,25})/gi,
    group: 1,
  },
  // 12. Controlled High-Entropy Strings (inside quotes or after =/:, excluding UUIDs, URLs & code identifiers)
  {
    id: 'high_entropy',
    category: 'SECRET',
    regex: /(?:['"`]|[:=]\s*)([A-Za-z0-9+/=_-]{20,128})(?=['"`\s,;}\n]|$)/g,
    group: 1,
    validate: (val) => {
      if (UUID_RE.test(val)) return false;
      if (/^https?:\/\//i.test(val) || val.includes('__RUTA_') || val.startsWith('{{')) return false;
      if (/^[a-z]+(?:[A-Z][a-z0-9]+)+$/.test(val)) return false; // camelCase identifier
      if (/^[a-z]+(?:_[a-z0-9]+)+$/.test(val)) return false; // snake_case identifier
      if (!(/[a-z]/.test(val) && /[A-Z]/.test(val) && /\d/.test(val))) return false;
      return shannonEntropy(val) >= 4.2;
    },
  },
];
