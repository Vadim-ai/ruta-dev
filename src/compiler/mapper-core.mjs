// Ruta v0.8.1 Browser-Safe Polyglot Context Compressor & Code Cleaner Core (`ruta map`)
// Zero Node.js dependencies — runs identically in CLI, MCP, and Web Browser.
// Supports two modes:
//   - 'map'   (default): ultra-compact signature + semantic summary map (-75% to -94% tokens)
//   - 'clean'          : lossless code cleaner (strips comments, blank lines & bloat; 100% logic kept)

import { tokenize } from './lexer.mjs';
import { parse } from './parser.mjs';
import { estimateTokens } from './metrics.mjs';

function getExt(label) {
  const idx = String(label || '').lastIndexOf('.');
  return idx >= 0 ? label.slice(idx).toLowerCase() : '.ruta';
}

function fmtType(t) {
  if (!t) return 'void';
  if (t.kind === 'LiteralType') return JSON.stringify(t.value);
  if (t.kind === 'UnionType') return t.members.map(fmtType).join('|');
  if (t.kind === 'ObjectType') return `{${t.fields.map((f) => `${f.name}:${fmtType(f.type)}`).join(',')}}`;
  if (t.kind === 'NamedType') return t.args.length ? `${t.name}<${t.args.map(fmtType).join(',')}>` : t.name;
  return '?';
}

export function mapRutaSource(source, label) {
  const ast = parse(tokenize(source));
  const lines = [`# ${label}`];

  for (const d of ast.body) {
    if (d.kind === 'TypeDecl') {
      lines.push(`type ${d.name}=${fmtType(d.typeExpr)}`);
    } else if (d.kind === 'FnDecl') {
      const ps = d.params.map((p) => `${p.name}:${fmtType(p.type)}`).join(',');
      const ret = d.returnType ? `->${fmtType(d.returnType)}` : '';
      const caps = d.uses.length ? ` uses:${d.uses.map((c) => (c.scope ? `${c.name}<${c.scope}>` : c.name)).join(',')}` : '';
      const lims = Object.keys(d.limits).length ? ` limit:${Object.entries(d.limits).map(([k, v]) => `${k}=${v}`).join(',')}` : '';
      lines.push(`fn ${d.name}(${ps})${ret}${caps}${lims}`);
    } else if (d.kind === 'CrudDecl') {
      const auth = d.auth ? ` auth:${d.auth.kind}=${d.auth.value}` : '';
      lines.push(`crud "${d.basePath}"->${d.entity}${fmtType(d.schema)}${auth}`);
    } else if (d.kind === 'RouteDecl') {
      lines.push(`route ${d.method} "${d.path}"->${d.handler}`);
    }
  }
  return lines.join('\n');
}

function extractSemanticHints(rawLines, langKey) {
  const deps = [];
  const cases = [];
  const guards = [];

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || line.startsWith('#') || line.startsWith('*')) continue;

    // Imports / dependencies
    let m;
    if (langKey === 'java' && (m = line.match(/^import\s+(?:static\s+)?([\w.*]+);/))) {
      deps.push(m[1].split('.').pop());
    } else if (langKey === 'py' && (m = line.match(/^(?:from\s+([\w.]+)\s+import\s+([\w,\s*]+)|import\s+([\w.,\s]+))/))) {
      deps.push((m[1] || m[3] || '').trim().split(',')[0]);
    } else if (langKey === 'js' && (m = line.match(/^import\s+.*?from\s+['"]([^'"]+)['"]/))) {
      deps.push(m[1]);
    } else if (langKey === 'php' && (m = line.match(/^use\s+([\w\\]+);/))) {
      deps.push(m[1].split('\\').pop());
    } else if (langKey === 'go' && (m = line.match(/^"([\w./-]+)"$/))) {
      deps.push(m[1].split('/').pop());
    }

    // Switch / match branches
    if ((m = line.match(/^case\s+([^:]+):/))) {
      cases.push(m[1].trim());
    }

    // Key validation / error guards (capped later)
    if (guards.length < 3 && (/throw\s+new\s+\w+|if\s*\([^)]{2,40}\)\s*\{?\s*(?:return\s+(?:false|null|err)|throw)|!= 0|== 0/.test(line))) {
      guards.push(line.replace(/\s*\{\s*$/, '').replace(/\s+/g, ' ').slice(0, 72));
    }
  }

  const hints = [];
  const uniqDeps = [...new Set(deps.filter(Boolean))].slice(0, 6);
  if (uniqDeps.length) hints.push(`  uses: ${uniqDeps.join(', ')}`);
  const uniqCases = [...new Set(cases)].slice(0, 8);
  if (uniqCases.length) hints.push(`  branches: ${uniqCases.join(' | ')}`);
  if (guards.length) hints.push(`  guards: ${guards.join('; ')}`);
  return hints;
}

export function mapPolyglotSource(source, label, ext) {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const rawLines = stripped.replace(/\r\n/g, '\n').split('\n');
  const out = [`# ${label}`];
  const seen = new Set();

  const sigPatterns = {
    js: /^\s*(export\s+)?(default\s+)?(async\s+)?(function\s+\w+|class\s+\w+|interface\s+\w+|type\s+\w+\s*=|enum\s+\w+|const\s+\w+\s*=\s*(async\s*)?\()/,
    py: /^\s*(async\s+def\s+\w+|def\s+\w+|class\s+\w+|@(?:app|router)\.\w+)/,
    php: /^\s*(?:(?:public|protected|private|static|final|abstract)\s+)*(function\s+\w+|class\s+\w+|interface\s+\w+|enum\s+\w+|trait\s+\w+)/,
    java: /^\s*(?:(?:public|protected|private|static|final|abstract)\s+)*(?:class|interface|enum|record)\s+\w+|^\s*(?:public|protected|private)\s+(?:static\s+)?[\w<>\[\],\s]+\s+\w+\s*\(/,
    go: /^\s*(func\s+(?:\([^)]+\)\s*)?\w+|type\s+\w+\s+(?:struct|interface|=))/,
  };

  let langKey = 'js';
  if (ext === '.py') langKey = 'py';
  else if (ext === '.php') langKey = 'php';
  else if (ext === '.java') langKey = 'java';
  else if (ext === '.go') langKey = 'go';

  const re = sigPatterns[langKey];

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || line.startsWith('#') || line.startsWith('*')) continue;
    if (re.test(line)) {
      const clean = line.replace(/\s*\{\s*$/, '').replace(/\s+/g, ' ').slice(0, 140);
      if (!seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
  }

  // Enrich compact single-entry scripts (e.g. small Java/Python/TS files with <= 3 signatures)
  // so humans & AI immediately see what the file actually does (deps, branches, guards)
  if (out.length <= 4) {
    const hints = extractSemanticHints(rawLines, langKey);
    out.push(...hints);
  }

  return out.join('\n');
}

function compactOutsideStrings(line) {
  let out = '';
  let quote = null;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      out += ch;
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      out += ch;
      continue;
    }
    // Strip inline // comments outside strings (skip http:// or https://)
    if (ch === '/' && line[i + 1] === '/' && (i === 0 || line[i - 1] !== ':')) {
      break;
    }
    out += ch;
  }
  // Compact spaces around punctuation outside strings
  let res = '';
  quote = null;
  escaped = false;
  const trimmed = out.trim();
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (quote) {
      res += ch;
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      res += ch;
      continue;
    }
    if (ch === ' ' || ch === '\t') {
      const prev = res[res.length - 1] || '';
      const next = trimmed[i + 1] || '';
      if (!next || next === ' ' || next === '\t') continue;
      if (',;({[=+-*/<>!&|:'.includes(prev) || ',;)}]=+-*/<>!&|:'.includes(next)) continue;
      res += ' ';
      continue;
    }
    res += ch;
  }
  return res;
}

export function cleanSource(source, label = 'module.ts') {
  const ext = getExt(label);
  const indentSignificant = ext === '.py' || ext === '.ruta';
  const withoutBlockComments = indentSignificant
    ? source
    : source.replace(/\/\*[\s\S]*?\*\//g, '');

  const rawLines = withoutBlockComments.replace(/\r\n/g, '\n').split('\n');
  const out = [];

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!indentSignificant && (trimmed.startsWith('//') || trimmed.startsWith('*'))) continue;
    if (indentSignificant && trimmed.startsWith('#') && !trimmed.startsWith('#!')) continue;

    if (indentSignificant) {
      const leading = raw.match(/^\s*/)[0].replace(/\t/g, '  ').length;
      const level = Math.round(leading / 2);
      const body = compactOutsideStrings(trimmed);
      if (body) out.push(' '.repeat(level) + body);
    } else {
      const compact = compactOutsideStrings(trimmed);
      if (compact) out.push(compact);
    }
  }

  const cleaned = out.join('\n');
  const fullTokens = estimateTokens(source);
  const mapTokens = estimateTokens(cleaned);
  const fullLines = source ? source.replace(/\r\n/g, '\n').split('\n').length : 0;
  const mapLines = cleaned ? cleaned.split('\n').length : 0;

  return {
    map: cleaned,
    fullLines,
    mapLines,
    fullTokens,
    mapTokens,
    savedPct: fullTokens > 0 ? Math.max(0, Math.round((1 - mapTokens / fullTokens) * 100)) : 0,
  };
}

export function mapSource(source, label = 'module.ruta', options = {}) {
  const mode = options.mode || 'map';
  if (mode === 'clean') {
    return { ...cleanSource(source, label), mode: 'clean' };
  }
  const ext = getExt(label);
  const mapText = ext === '.ruta' ? mapRutaSource(source, label) : mapPolyglotSource(source, label, ext);

  // Auto mode: if a non-.ruta snippet has <= 2 signatures (e.g. a small 1-function script like Java main()),
  // automatically return lossless Clean Code so the user never sees "empty" output or loses logic.
  if (mode === 'auto' && ext !== '.ruta') {
    const sigCount = mapText.split('\n').filter((l) => l && !l.startsWith('#') && !l.startsWith('  ')).length;
    const fullLines = source ? source.replace(/\r\n/g, '\n').split('\n').length : 0;
    if (sigCount <= 2 && fullLines <= 80) {
      const cleaned = cleanSource(source, label);
      return { ...cleaned, mode: 'clean' };
    }
  }

  const fullTokens = estimateTokens(source);
  const mapTokens = estimateTokens(mapText);
  const fullLines = source ? source.replace(/\r\n/g, '\n').split('\n').length : 0;
  const mapLines = mapText ? mapText.split('\n').length : 0;
  return {
    map: mapText,
    mode: 'map',
    fullLines,
    mapLines,
    fullTokens,
    mapTokens,
    savedPct: fullTokens > 0 ? Math.max(0, Math.round((1 - mapTokens / fullTokens) * 100)) : 0,
  };
}
