#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync, existsSync, watch } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { compile, calculateEconomics } from '../src/compiler/index.mjs';
import { compileFile } from '../src/compiler/bundler.mjs';
import { mapPath } from '../src/compiler/mapper.mjs';
import { shieldFile, restoreFile } from '../src/shield/cli-fs.mjs';
import { startDevServer, runRutaTests } from '../src/runtime/dev-server.mjs';

const BIN_DIR = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const cmd = args[0];
const targetArg = args[1];
const isJson = args.includes('--json');

if (!cmd || cmd === '--help' || cmd === '-h') {
  console.log(`Ruta v1.0 — AI-Native Language (6 Targets), Code Cleaner & Privacy Shield

Usage:
  ruta shield <file> [--restore] [--style code|brackets] [--terms a,b] [--out f]
                                                     Mask secrets/PII locally (0 bytes to cloud) or restore AI reply
  ruta map <file|dir>                                Print compact contract map (-70–94% AI input tokens)
  ruta init <dir>                                    Create a ready-to-run starter project
  ruta dev <file.ruta> [--port 3000]                 Start live hot-reload HTTP dev server
  ruta watch <file.ruta> [--out f.ts]                Auto-compile .ruta -> .ts on every save (<10ms)
  ruta mcp                                           Start minified zero-dependency MCP server over stdio
  ruta lsp                                           Start zero-dependency LSP server for VS Code / Cursor
  ruta grammar                                       Print official GBNF grammar for constrained LLM decoding
  ruta test <file.ruta>                              Run inline test blocks in a .ruta file
  ruta check <file.ruta> [--json]                    Run multi-file OWASP, Taint, Capability & Contract check
  ruta compile <file.ruta> [--target ts|go|py|rust|java|php] [--out]
                                                     Compile .ruta to TypeScript, Go, Python, Rust, Java, or PHP
  ruta metrics <file.ruta>                           Show token savings & 10x+ cost economics
`);
  process.exit(0);
}

if (cmd === 'shield') {
  if (!targetArg) {
    console.error("Missing file argument for 'shield'. Usage: ruta shield <file> [--restore] [--style code|brackets]");
    process.exit(1);
  }
  const vaultIdx = args.indexOf('--vault');
  const vaultPath = vaultIdx !== -1 && args[vaultIdx + 1] ? args[vaultIdx + 1] : '.ruta/shield-vault.json';
  const outIdx = args.indexOf('--out');
  const outPath = outIdx !== -1 && args[outIdx + 1] ? resolve(args[outIdx + 1]) : null;

  if (args.includes('--restore')) {
    const res = restoreFile(targetArg, vaultPath);
    if (outPath) writeFileSync(outPath, res.restoredText, 'utf8');
    if (isJson) {
      console.log(JSON.stringify(res));
    } else {
      if (!outPath) process.stdout.write(res.restoredText + '\n');
      console.error(`\n✔ Restored ${res.restoredCount} placeholder(s) locally from ${vaultPath}`);
    }
    process.exit(0);
  }

  const styleIdx = args.indexOf('--style');
  const style = styleIdx !== -1 && args[styleIdx + 1] === 'code' ? 'code' : 'brackets';
  const termsIdx = args.indexOf('--terms');
  const customTerms = termsIdx !== -1 && args[termsIdx + 1] ? args[termsIdx + 1].split(',') : [];

  const res = shieldFile(targetArg, { style, customTerms, vaultPath });
  if (outPath) writeFileSync(outPath, res.maskedText, 'utf8');
  if (isJson) {
    console.log(JSON.stringify({ maskedText: res.maskedText, stats: res.stats, vaultPath: res.vaultPath }));
  } else {
    if (!outPath) process.stdout.write(res.maskedText + '\n');
    console.error(`\n✔ Masked ${res.stats.totalMasked} item(s) (${res.stats.uniqueEntities} unique). Local vault saved -> ${res.vaultPath}`);
  }
  process.exit(0);
}

if (cmd === 'map') {
  const res = mapPath(targetArg || '.');
  if (isJson) {
    console.log(JSON.stringify(res));
  } else {
    console.log(res.map);
    console.error(`\n# Mapped ${res.files} file(s): ${res.mapTokens} tokens vs ${res.fullTokens} full (-${res.savedPct}%)`);
  }
  process.exit(0);
}

if (cmd === 'grammar') {
  process.stdout.write(readFileSync(join(BIN_DIR, '..', 'grammars', 'ruta.gbnf'), 'utf8'));
  process.exit(0);
}

if (cmd === 'lsp') {
  const child = spawn(process.execPath, [join(BIN_DIR, 'lsp-server.mjs')], { stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 0));
} else if (cmd === 'mcp') {
  const child = spawn(process.execPath, [join(BIN_DIR, 'mcp-server.mjs')], { stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 0));
} else if (cmd === 'init') {
  const dir = resolve(targetArg || 'my-ruta-app');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const starterApp = `# Ruta v0.3 Starter API — Safe by Construction
type Role = "admin" | "user"
type User = { id: Uuid, name: str, role: Role }
type ApiErr = NotFound | InvalidUuid | Forbidden | DbError

fn get_user(raw_id: Untrusted<str>) -> Result<User, ApiErr>
  uses db.read<Users>
  limit time=500ms, mem=16mb
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, name, role FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)

fn check_access(role: Role) -> Result<str, ApiErr>:
  match role:
    "admin" => return ok("full_access")
    "user" => return ok("read_only")
    _ => return err(Forbidden)

route GET "/api/users/:id" -> get_user

test "admin gets full access":
  res = check_access("admin")
  assert res.ok == true
`;

  const cursorRules = `# Ruta AI Agent Rules
Always write backend handlers in .ruta files using Ruta v0.3:
1. Mark all external inputs as Untrusted<str> and sanitize via parse.* or sanitize.*.
2. Declare all side effects explicitly with uses db.read<...>, http.get<...>, env.read<...>.
3. Always use parameterized SQL ($1, $2), never string concatenation.
4. Always run: ruta check app.ruta --json and apply the returned 'fix' fields.
5. Test live with: ruta dev app.ruta
`;

  writeFileSync(join(dir, 'app.ruta'), starterApp, 'utf8');
  writeFileSync(join(dir, '.cursorrules'), cursorRules, 'utf8');
  console.log(`✔ Initialized Ruta v0.4 project in ${dir}`);
  console.log(`  Next steps:\n    cd ${targetArg || 'my-ruta-app'}\n    ruta check app.ruta\n    ruta test app.ruta\n    ruta dev app.ruta`);
  process.exit(0);
} else {
  if (!targetArg) {
    console.error(`Missing file argument for '${cmd}'. Run 'ruta --help'.`);
    process.exit(1);
  }

  if (cmd === 'watch') {
    const absPath = resolve(targetArg);
    const outIdx = args.indexOf('--out');
    const outPath = resolve(outIdx !== -1 && args[outIdx + 1] ? args[outIdx + 1] : targetArg.replace(/\.ruta$/, '.ts'));

    const buildOnce = () => {
      const t0 = performance.now();
      const res = compile(readFileSync(absPath, 'utf8'));
      const ms = (performance.now() - t0).toFixed(1);
      if (res.ok) {
        writeFileSync(outPath, res.typescript, 'utf8');
        console.log(`✔ [${ms}ms] Compiled ${targetArg} -> ${outPath} (-${res.metrics.tokenReductionPct}% tokens)`);
      } else {
        console.error(`✖ [${ms}ms] Blocked (${res.diagnostics.length} errors):`);
        for (const d of res.diagnostics) console.error(`  [${d.code}] line ${d.line}:${d.col} — ${d.message}`);
      }
    };

    buildOnce();
    let timer = null;
    watch(absPath, () => {
      clearTimeout(timer);
      timer = setTimeout(buildOnce, 60);
    });
    console.log(`⚡ Watching ${targetArg} -> ${outPath} ...`);
    process.on('SIGINT', () => process.exit(0));
  } else if (cmd === 'dev') {
  const portIdx = args.indexOf('--port');
  const port = portIdx !== -1 && args[portIdx + 1] ? Number(args[portIdx + 1]) : 3000;
  await startDevServer(targetArg, { port, watchFile: true });
  // Keep running until Ctrl+C
  process.on('SIGINT', () => process.exit(0));
} else if (cmd === 'test') {
  const source = readFileSync(resolve(targetArg), 'utf8');
  const report = await runRutaTests(source);
  if (isJson) {
    console.log(JSON.stringify(report, null, 2));
  } else if (report.diagnostics.length > 0) {
    for (const d of report.diagnostics) {
      console.error(`✖ [${d.code}] line ${d.line}:${d.col} — ${d.message}\n  Fix: ${d.fix}`);
    }
  } else {
    for (const r of report.results) {
      console.log(r.ok ? `✔ ${r.name}` : `✖ ${r.name}: ${r.error}`);
    }
    console.log(`\n${report.passed} passed, ${report.failed} failed`);
  }
  process.exit(report.ok ? 0 : 1);
} else {
  const targetIdx = args.indexOf('--target');
  const target = targetIdx !== -1 && args[targetIdx + 1] ? args[targetIdx + 1] : 'ts';
  const source = readFileSync(resolve(targetArg), 'utf8');
  const result = compileFile(targetArg, { target });

  if (cmd === 'check') {
    if (isJson) {
      console.log(JSON.stringify({ ok: result.ok, diagnostics: result.diagnostics, securityReport: result.securityReport }, null, 2));
    } else if (result.ok) {
      console.log(`✔ Ruta check passed (${result.metrics.elangueTokens} tokens -> ${result.metrics.typescriptTokens} TS tokens, -${result.metrics.tokenReductionPct}%)`);
    } else {
      for (const d of result.diagnostics) {
        console.error(`✖ [${d.code}] line ${d.line}:${d.col} — ${d.message}\n  Fix: ${d.fix}`);
      }
    }
    process.exit(result.ok ? 0 : 1);
  }

  if (cmd === 'metrics') {
    const econ = calculateEconomics({
      elangueCode: source,
      compiledTsCode: result.typescript || '',
    });
    console.log(JSON.stringify(econ, null, 2));
    process.exit(0);
  }

  if (cmd === 'compile') {
    if (!result.ok) {
      if (isJson) {
        console.log(JSON.stringify({ ok: false, diagnostics: result.diagnostics }, null, 2));
      } else {
        for (const d of result.diagnostics) {
          console.error(`✖ [${d.code}] line ${d.line}:${d.col} — ${d.message}\n  Fix: ${d.fix}`);
        }
      }
      process.exit(1);
    }

    const outIdx = args.indexOf('--out');
    const codeOut = result.output || result.typescript;
    if (outIdx !== -1 && args[outIdx + 1]) {
      writeFileSync(resolve(args[outIdx + 1]), codeOut, 'utf8');
      console.log(`✔ Compiled (${target}) to ${args[outIdx + 1]}`);
    } else if (isJson) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      process.stdout.write(codeOut);
    }
    process.exit(0);
  }

  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}
}
