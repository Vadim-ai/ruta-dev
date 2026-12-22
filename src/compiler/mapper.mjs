// Ruta v0.8 Universal Polyglot Context Compressor (`ruta map`)
// Compresses .ruta, .ts, .js, .py, .php, .java, and .go codebases into clean signature-only maps
// Cuts 75–92% of AI input tokens on large existing projects (e.g. 40,000 lines -> ~4,000 lines) with zero custom scripts.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { estimateTokens } from './metrics.mjs';
import { mapSource, mapPolyglotSource } from './mapper-core.mjs';

export { mapSource };

const SUPPORTED_EXTS = new Set(['.ruta', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.py', '.php', '.java', '.go']);

export function mapPath(targetPath) {
  const abs = resolve(targetPath);
  const files = [];

  function walk(p) {
    const st = statSync(p);
    if (st.isFile() && SUPPORTED_EXTS.has(extname(p).toLowerCase())) {
      files.push(p);
    } else if (st.isDirectory()) {
      for (const entry of readdirSync(p)) {
        if (entry === 'node_modules' || entry === '.git' || entry === 'dist' || entry === 'dist-site' || entry === 'vendor') continue;
        walk(join(p, entry));
      }
    }
  }

  walk(abs);
  const maps = [];
  let fullTokens = 0;
  let mapTokens = 0;
  let fullLines = 0;
  let mapLines = 0;

  for (const f of files) {
    const rel = relative(process.cwd(), f) || f;
    const src = readFileSync(f, 'utf8');
    fullLines += src.split('\n').length;
    try {
      const r = mapSource(src, rel, { mode: 'map' });
      maps.push(r.map);
      fullTokens += r.fullTokens;
      mapTokens += r.mapTokens;
      mapLines += r.map.split('\n').length;
    } catch {
      const r = mapPolyglotSource(src, rel, '.py');
      maps.push(r);
      fullTokens += estimateTokens(src);
      mapTokens += estimateTokens(r);
      mapLines += r.split('\n').length;
    }
  }

  return {
    files: files.length,
    fullLines,
    mapLines,
    fullTokens,
    mapTokens,
    savedPct: fullTokens > 0 ? Math.max(0, Math.round((1 - mapTokens / fullTokens) * 100)) : 0,
    map: maps.join('\n'),
  };
}
