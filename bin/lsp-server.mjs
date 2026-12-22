#!/usr/bin/env node
// Ruta v0.6 Zero-Dependency Language Server Protocol (LSP) Server
// Provides real-time OWASP diagnostics (red squiggles) & hover docs in VS Code, Cursor, Neovim, Zed.

import { compile } from '../src/compiler/index.mjs';

const HOVER_DOCS = {
  Untrusted: '**`Untrusted<T>`** — Taint-tracked external input. Must be validated via `parse.*`, `sanitize.*`, or `crypto.verify` before reaching `db.*`, `http.*`, `fs.*`, or `html.raw`.',
  uses: '**`uses <capability>`** — Explicit least-privilege capability declaration (e.g. `uses db.read<Users>`, `uses env.read<"KEY">`). Functions are pure by default.',
  limit: '**`limit time=500ms, mem=16mb`** — Resource budget compiled to `AbortSignal.timeout` (TS) or `context.WithTimeout` (Go).',
  require: '**`require <condition>`** — Business-rule precondition contract checked at function entry (e.g. `require amount > 0`). Emits `CONTRACT_VIOLATION` if violated.',
  ensure: '**`ensure <condition>`** — Postcondition contract verifying function output invariants.',
  route: '**`route METHOD "/path" -> handler`** — Declarative HTTP route checked at compile time.',
  match: '**`match expr:`** — Exhaustive pattern matching (requires a fallback `_ => ...` arm).',
  parse: '**`parse.*`** — Verified safe parsers (`parse.uuid`, `parse.int`, `parse.email`, `parse.enum`) that clear `Untrusted<T>` taint.',
  sanitize: '**`sanitize.*`** — OWASP sanitizers (`sanitize.html`, `sanitize.url`, `sanitize.path`, `sanitize.text`) that clear `Untrusted<T>` taint.',
};

const docs = new Map(); // uri -> text
let buffer = Buffer.alloc(0);

function sendLsp(message) {
  const json = JSON.stringify(message);
  const bytes = Buffer.byteLength(json, 'utf8');
  process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
}

function publishDiagnostics(uri, text) {
  const res = compile(text);
  const diagnostics = (res.diagnostics || []).map((d) => {
    const line = Math.max(0, (d.line || 1) - 1);
    const col = Math.max(0, (d.col || 1) - 1);
    return {
      range: {
        start: { line, character: col },
        end: { line, character: col + 12 },
      },
      severity: d.severity === 'warning' ? 2 : 1, // 1 = Error, 2 = Warning
      code: d.code,
      source: 'ruta-owasp',
      message: `${d.message}${d.fix ? `\nFix: ${d.fix}` : ''}`,
    };
  });

  sendLsp({
    jsonrpc: '2.0',
    method: 'textDocument/publishDiagnostics',
    params: { uri, diagnostics },
  });
}

function wordAtPosition(text, lineIdx, charIdx) {
  const lines = text.split('\n');
  const line = lines[lineIdx] || '';
  let start = charIdx;
  while (start > 0 && /[a-zA-Z0-9_]/.test(line[start - 1])) start--;
  let end = charIdx;
  while (end < line.length && /[a-zA-Z0-9_]/.test(line[end])) end++;
  return line.slice(start, end);
}

function handleMessage(msg) {
  const { id, method, params } = msg;

  if (method === 'initialize') {
    sendLsp({
      jsonrpc: '2.0',
      id,
      result: {
        capabilities: {
          textDocumentSync: 1, // Full sync
          hoverProvider: true,
        },
        serverInfo: { name: 'ruta-lsp', version: '0.6.0' },
      },
    });
    return;
  }

  if (method === 'textDocument/didOpen') {
    const { uri, text } = params.textDocument;
    docs.set(uri, text);
    publishDiagnostics(uri, text);
    return;
  }

  if (method === 'textDocument/didChange') {
    const uri = params.textDocument.uri;
    const text = params.contentChanges?.[0]?.text ?? '';
    docs.set(uri, text);
    publishDiagnostics(uri, text);
    return;
  }

  if (method === 'textDocument/didSave') {
    const uri = params.textDocument.uri;
    if (params.text !== undefined) docs.set(uri, params.text);
    publishDiagnostics(uri, docs.get(uri) || '');
    return;
  }

  if (method === 'textDocument/hover') {
    const uri = params.textDocument.uri;
    const text = docs.get(uri) || '';
    const word = wordAtPosition(text, params.position.line, params.position.character);
    const md = HOVER_DOCS[word];
    sendLsp({
      jsonrpc: '2.0',
      id,
      result: md ? { contents: { kind: 'markdown', value: md } } : null,
    });
    return;
  }

  if (method === 'shutdown') {
    sendLsp({ jsonrpc: '2.0', id, result: null });
    return;
  }

  if (method === 'exit') {
    process.exit(0);
  }
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (true) {
    const headerEnd = buffer.indexOf('\r\n\r\n');
    if (headerEnd === -1) break;
    const headerStr = buffer.slice(0, headerEnd).toString('utf8');
    const match = headerStr.match(/Content-Length:\s*(\d+)/i);
    if (!match) {
      buffer = buffer.slice(headerEnd + 4);
      continue;
    }
    const len = Number(match[1]);
    const total = headerEnd + 4 + len;
    if (buffer.length < total) break;
    const bodyStr = buffer.slice(headerEnd + 4, total).toString('utf8');
    buffer = buffer.slice(total);
    try {
      handleMessage(JSON.parse(bodyStr));
    } catch {}
  }
});
