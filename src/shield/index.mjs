// Ruta Privacy Shield v0.9 — Local Zero-Dependency Masking & Reversible Restoration Core
// Runs 100% locally in Browser (RAM-only) and Node.js (CLI / MCP) — 0 bytes sent to servers.

import { BUILTIN_RULES, isReadableBase64 } from './rules.mjs';

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatPlaceholder(category, index, style) {
  if (style === 'code') {
    if (category === 'EMAIL') return `user${index}@redacted.local`;
    if (category === 'IP') return `192.0.2.${Math.min(254, index)}`;
    if (category === 'DOMAIN') return `internal-${index}.redacted.local`;
    if (category === 'DB_URL') return `db_user_${index}:redacted@db-${index}.redacted.local`;
    return `__RUTA_${category}_${index}__`;
  }
  return `{{${category}_${index}}}`;
}

function overlaps(spans, start, end) {
  for (const s of spans) {
    if (start < s.end && end > s.start) return true;
  }
  return false;
}

/**
 * Masks secrets, PII, internal domains, and custom terms in code or text.
 * @param {string} input Raw source code, .env, logs, or prompt text
 * @param {object} [options]
 * @param {'brackets'|'code'} [options.style='brackets'] Placeholder format
 * @param {string[]} [options.customTerms=[]] Extra words/names to redact (Free: up to 5; Pro policy: unlimited)
 * @param {object} [options.vault] Optional existing vault to continue deterministic numbering across files
 * @param {object} [options.policy] Pro extension point for corporate rule sets / policies
 * @returns {{ maskedText: string, vault: object, stats: object }}
 */
export function mask(input, options = {}) {
  const text = String(input ?? '');
  const style = options.style === 'code' ? 'code' : 'brackets';
  const policy = options.policy || null;
  const maxCustom = policy && policy.unlimitedCustom ? Infinity : 20;

  const customTerms = (options.customTerms || [])
    .map((t) => String(t).trim())
    .filter((t) => t.length >= 2)
    .slice(0, maxCustom);

  const allowSet = new Set(Array.isArray(options.allowValues) ? options.allowValues.map(String) : []);

  // Build reverse lookup from any incoming vault for deterministic cross-file masking
  const vaultEntries = options.vault && options.vault.entries ? { ...options.vault.entries } : {};
  const valueToPlaceholder = new Map();
  const counters = {};

  for (const [ph, orig] of Object.entries(vaultEntries)) {
    valueToPlaceholder.set(orig, ph);
    const m = ph.match(/([A-Z_]+)_(\d+)/);
    if (m) {
      counters[m[1]] = Math.max(counters[m[1]] || 0, Number(m[2]));
    }
  }

  const getOrCreatePlaceholder = (category, value) => {
    if (valueToPlaceholder.has(value)) return valueToPlaceholder.get(value);
    const nextIdx = (counters[category] || 0) + 1;
    counters[category] = nextIdx;
    const ph = formatPlaceholder(category, nextIdx, style);
    valueToPlaceholder.set(value, ph);
    vaultEntries[ph] = value;
    return ph;
  };

  const spans = [];
  const byCategory = {};
  const byRule = {};

  // 1. Custom corporate / client terms first (highest user priority)
  for (const term of customTerms) {
    const re = new RegExp(`(?<!\\w)${escapeRegex(term)}(?!\\w)`, 'gi');
    let m;
    while ((m = re.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (overlaps(spans, start, end)) continue;
      spans.push({ start, end, value: m[0], category: 'TERM', ruleId: 'custom_term' });
    }
  }

  // 2. Built-in priority-ordered rules
  const enabledCategories = options.categories ? new Set(options.categories) : null;
  for (const rule of BUILTIN_RULES) {
    if (enabledCategories && !enabledCategories.has(rule.category)) continue;
    const re = new RegExp(rule.regex.source, rule.regex.flags);
    let m;
    while ((m = re.exec(text)) !== null) {
      let value = m[0];
      let start = m.index;
      if (rule.group && m[rule.group] !== undefined && m[rule.group] !== '') {
        value = m[rule.group];
        const rel = m[0].indexOf(value);
        if (rel < 0) continue;
        start = m.index + rel;
      }
      const end = start + value.length;
      if (!value || overlaps(spans, start, end)) continue;
      if (rule.validate && !rule.validate(value, m)) continue;
      const effectiveRuleId = rule.id === 'high_entropy' && isReadableBase64(value) ? 'base64_text' : rule.id;
      spans.push({ start, end, value, category: rule.category, ruleId: effectiveRuleId });
    }
  }

  // Apply replacements from right to left so indices stay exact
  spans.sort((a, b) => a.start - b.start);
  const itemsByValue = new Map();
  const resolved = [];

  for (const s of spans) {
    const isAllowed = allowSet.has(s.value);
    const placeholder = isAllowed ? null : getOrCreatePlaceholder(s.category, s.value);

    if (!itemsByValue.has(s.value)) {
      itemsByValue.set(s.value, {
        placeholder: placeholder || `(${s.category})`,
        original: s.value,
        category: s.category,
        ruleId: s.ruleId,
        count: 0,
        allowed: isAllowed,
      });
    }
    itemsByValue.get(s.value).count += 1;

    if (!isAllowed) {
      byCategory[s.category] = (byCategory[s.category] || 0) + 1;
      byRule[s.ruleId] = (byRule[s.ruleId] || 0) + 1;
      resolved.push({ ...s, placeholder });
    }
  }

  let maskedText = text;
  for (let i = resolved.length - 1; i >= 0; i--) {
    const r = resolved[i];
    maskedText = maskedText.slice(0, r.start) + r.placeholder + maskedText.slice(r.end);
  }

  const items = [...itemsByValue.values()];

  return {
    maskedText,
    vault: {
      version: 1,
      style,
      createdAt: new Date().toISOString(),
      entries: vaultEntries,
    },
    items,
    stats: {
      totalMasked: resolved.length,
      uniqueEntities: Object.keys(vaultEntries).length,
      allowedCount: items.filter((it) => it.allowed).length,
      byCategory,
      byRule,
    },
  };
}

/**
 * Reversibly restores original values in an AI response using the local vault.
 * Safe against special regex replacement sequences ($1, $&) in restored secrets.
 */
export function unmask(aiOutput, vault) {
  let restoredText = String(aiOutput ?? '');
  const entries = vault && vault.entries ? vault.entries : {};
  // Longest placeholders first so {{SECRET_10}} is never partially matched by {{SECRET_1}}
  const keys = Object.keys(entries).sort((a, b) => b.length - a.length);

  let restoredCount = 0;
  const missing = [];

  for (const key of keys) {
    if (restoredText.includes(key)) {
      const parts = restoredText.split(key);
      restoredCount += parts.length - 1;
      restoredText = parts.join(entries[key]);
    } else {
      missing.push(key);
    }
  }

  return {
    restoredText,
    restoredCount,
    missing,
  };
}

/**
 * Quick read-only scan returning only threat stats (without building masked text).
 */
export function analyze(input, options = {}) {
  const res = mask(input, options);
  return res.stats;
}
