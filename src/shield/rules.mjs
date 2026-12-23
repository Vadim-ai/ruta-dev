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
  // 9. Phone Numbers (international formats like +7 (999) 123-45-67 or +1-555-234-5678)
  {
    id: 'phone',
    category: 'PHONE',
    regex: /(?<!\w)\+\d{1,3}[\s.-]?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/g,
  },
  // 10. IPv4 Addresses (excluding localhost / 0.0.0.0)
  {
    id: 'ipv4',
    category: 'IP',
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
    validate: (val) => !SAFE_IPS.has(val) && !val.startsWith('192.0.2.'),
  },
  // 11. Internal Corporate Domains
  {
    id: 'internal_domain',
    category: 'DOMAIN',
    regex: /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:corp|internal|local|lan|intranet)\b/gi,
    validate: (val) => !val.toLowerCase().endsWith('redacted.local'),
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
