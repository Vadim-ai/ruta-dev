// Ruta v0.8 Browser-Safe Polyglot Context Compressor Core (`ruta map`)
// Zero Node.js dependencies — runs identically in CLI, MCP, and Web Browser.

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

  return out.join('\n');
}

export function mapSource(source, label = 'module.ruta') {
  const ext = getExt(label);
  const mapText = ext === '.ruta' ? mapRutaSource(source, label) : mapPolyglotSource(source, label, ext);
  const fullTokens = estimateTokens(source);
  const mapTokens = estimateTokens(mapText);
  const fullLines = source ? source.replace(/\r\n/g, '\n').split('\n').length : 0;
  const mapLines = mapText ? mapText.split('\n').length : 0;
  return {
    map: mapText,
    fullLines,
    mapLines,
    fullTokens,
    mapTokens,
    savedPct: fullTokens > 0 ? Math.max(0, Math.round((1 - mapTokens / fullTokens) * 100)) : 0,
  };
}
