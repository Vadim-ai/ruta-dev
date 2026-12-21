// Ruta v0.3 Safe Standard Library — zero external dependencies (Node.js 20+ native crypto)

import nodeCrypto from 'node:crypto';

export const ok = (value) => ({ ok: true, value });
export const err = (error) => ({ ok: false, error });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const parse = {
  uuid(raw) {
    if (typeof raw !== 'string' || !UUID_RE.test(raw.trim())) return err('InvalidUuid');
    return ok(raw.trim().toLowerCase());
  },
  int(raw) {
    const n = Number(raw);
    if (!Number.isInteger(n)) return err('InvalidInt');
    return ok(n);
  },
  email(raw) {
    if (typeof raw !== 'string' || !EMAIL_RE.test(raw.trim())) return err('InvalidEmail');
    return ok(raw.trim().toLowerCase());
  },
  enum(raw, allowed) {
    if (!Array.isArray(allowed) || !allowed.includes(raw)) return err('InvalidEnum');
    return ok(raw);
  },
};

export const sanitize = {
  html(raw) {
    return String(raw ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },
  text(raw) {
    return String(raw ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  },
  path(raw) {
    const cleaned = String(raw ?? '').replace(/\\/g, '/').replace(/\.\.+/g, '').replace(/^\/+/, '');
    if (!cleaned || cleaned.includes('\0')) return err('InvalidPath');
    return ok(cleaned);
  },
  url(raw) {
    try {
      const u = new URL(String(raw ?? ''));
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return err('InvalidUrl');
      // Block private loopback / metadata SSRF hosts by default
      const host = u.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host === '169.254.169.254' || host === '::1') {
        return err('SsrfBlocked');
      }
      return ok(u.toString());
    } catch {
      return err('InvalidUrl');
    }
  },
};

export const crypto = {
  hash(data) {
    return nodeCrypto.createHash('sha256').update(String(data)).digest('hex');
  },
  verify(rawBody, rawSig, secret) {
    if (typeof rawBody !== 'string' || typeof rawSig !== 'string' || !secret) return err('BadSignature');
    const expected = nodeCrypto.createHmac('sha256', String(secret)).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(rawSig);
    if (a.length !== b.length || !nodeCrypto.timingSafeEqual(a, b)) return err('BadSignature');
    return ok(rawBody);
  },
};

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

export const jwt = {
  sign(payload, secret, ttlSeconds = 3600) {
    if (!secret) return err('MissingSecret');
    const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const body = b64url(JSON.stringify({ ...payload, exp }));
    const sig = nodeCrypto.createHmac('sha256', String(secret)).update(`${header}.${body}`).digest('base64url');
    return ok(`${header}.${body}.${sig}`);
  },
  verify(token, secret) {
    if (typeof token !== 'string' || !secret) return err('InvalidToken');
    const parts = token.split('.');
    if (parts.length !== 3) return err('InvalidToken');
    const [header, body, sig] = parts;
    const expected = nodeCrypto.createHmac('sha256', String(secret)).update(`${header}.${body}`).digest('base64url');
    const a = Buffer.from(expected);
    const b = Buffer.from(sig);
    if (a.length !== b.length || !nodeCrypto.timingSafeEqual(a, b)) return err('InvalidToken');
    try {
      const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (data.exp && data.exp < Math.floor(Date.now() / 1000)) return err('TokenExpired');
      return ok(data);
    } catch {
      return err('InvalidToken');
    }
  },
};

export function createCache() {
  const store = new Map();
  return {
    set(key, value, ttlMs = 60_000) {
      store.set(String(key), { value, expiresAt: Date.now() + ttlMs });
      return ok(true);
    },
    get(key) {
      const entry = store.get(String(key));
      if (!entry) return ok(null);
      if (Date.now() > entry.expiresAt) {
        store.delete(String(key));
        return ok(null);
      }
      return ok(entry.value);
    },
    del(key) {
      store.delete(String(key));
      return ok(true);
    },
  };
}

export function createQueue() {
  const items = [];
  return {
    push(job) {
      items.push(job);
      return ok(items.length);
    },
    pop() {
      return ok(items.length > 0 ? items.shift() : null);
    },
    size() {
      return items.length;
    },
  };
}
