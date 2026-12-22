// Ruta v0.7 Contract Mapper (`ruta map`)
// Emits an ultra-compact signature-only map of a .ruta project (cuts ~70% of AI input tokens)

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { tokenize } from './lexer.mjs';
import { parse } from './parser.mjs';
import { estimateTokens } from './metrics.mjs';

function fmtType(t) {
  if (!t) return 'void';
  if (t.kind === 'LiteralType') return JSON.stringify(t.value);
  if (t.kind === 'UnionType') return t.members.map(fmtType).join('|');
  if (t.kind === 'ObjectType') return `{${t.fields.map((f) => `${f.name}:${fmtType(f.type)}`).join(',')}}`;
  if (t.kind === 'NamedType') return t.args.length ? `${t.name}<${t.args.map(fmtType).join(',')}>` : t.name;
  return '?';
}

export function mapSource(source, label = 'module.ruta') {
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

  const mapText = lines.join('\n');
  const fullTokens = estimateTokens(source);
  const mapTokens = estimateTokens(mapText);
  return {
    map: mapText,
    fullTokens,
    mapTokens,
    savedPct: fullTokens > 0 ? Math.max(0, Math.round((1 - mapTokens / fullTokens) * 100)) : 0,
  };
}

export function mapPath(targetPath) {
  const abs = resolve(targetPath);
  const files = [];

  function walk(p) {
    const st = statSync(p);
    if (st.isFile() && p.endsWith('.ruta')) {
      files.push(p);
    } else if (st.isDirectory()) {
      for (const entry of readdirSync(p)) {
        if (entry === 'node_modules' || entry === '.git') continue;
        walk(join(p, entry));
      }
    }
  }

  walk(abs);
  const maps = [];
  let fullTokens = 0;
  let mapTokens = 0;

  for (const f of files) {
    const rel = relative(process.cwd(), f) || f;
    const src = readFileSync(f, 'utf8');
    const r = mapSource(src, rel);
    maps.push(r.map);
    fullTokens += r.fullTokens;
    mapTokens += r.mapTokens;
  }

  return {
    files: files.length,
    map: maps.join('\n'),
    fullTokens,
    mapTokens,
    savedPct: fullTokens > 0 ? Math.max(0, Math.round((1 - mapTokens / fullTokens) * 100)) : 0,
  };
}
