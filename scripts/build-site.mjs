#!/usr/bin/env node
// Builds self-contained dist-site/ and ruta-site.zip for HIXX static hosting.
// Automatically cache-busts EVERY nested .mjs import (?v=<version>-<buildId>)
// so 24-hour CDN/browser caches can NEVER serve a mismatched module pair!

import { rmSync, mkdirSync, cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const buildTag = `${pkg.version.replace(/\./g, '')}-${Date.now().toString(36)}`;

rmSync('dist-site', { recursive: true, force: true });
rmSync('ruta-site.zip', { force: true });
mkdirSync('dist-site/compiler', { recursive: true });
mkdirSync('dist-site/shield', { recursive: true });

// Copy static web assets
for (const f of ['index.html', 'favicon.svg', 'llms.txt', 'robots.txt', 'sitemap.xml']) {
  cpSync(join('web', f), join('dist-site', f));
}
cpSync('sandbox/benchmark-results.json', 'dist-site/benchmark-results.json');

// Copy browser-safe compiler & shield modules and append ?v=<buildTag> to all relative .mjs imports
function copyAndBust(srcDir, dstDir, skipFiles = new Set()) {
  for (const name of readdirSync(srcDir)) {
    if (!name.endsWith('.mjs') || skipFiles.has(name)) continue;
    let code = readFileSync(join(srcDir, name), 'utf8');
    code = code.replace(/(from\s+['"]\.\/[^'"]+?\.mjs)(?:\?[^'"]*)?(['"])/g, `$1?v=${buildTag}$2`);
    writeFileSync(join(dstDir, name), code, 'utf8');
  }
}

copyAndBust('src/compiler', 'dist-site/compiler', new Set(['mapper.mjs', 'bundler.mjs']));
copyAndBust('src/shield', 'dist-site/shield', new Set(['cli-fs.mjs']));

// Update module import query strings in dist-site/index.html to match buildTag
let html = readFileSync('dist-site/index.html', 'utf8');
html = html.replace(/(from\s+['"]\.\/(?:compiler|shield)\/[^'"]+?\.mjs)(?:\?[^'"]*)?(['"])/g, `$1?v=${buildTag}$2`);
writeFileSync('dist-site/index.html', html, 'utf8');

execSync('zip -rq ../ruta-site.zip .', { cwd: 'dist-site' });
console.log(`✔ Built ruta-site.zip (buildTag=${buildTag}) — all nested .mjs imports cache-busted!`);
