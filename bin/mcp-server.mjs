#!/usr/bin/env node
// Ruta Zero-Dependency MCP Server (JSON-RPC 2.0 over stdio)
// Plugs directly into Cursor, Claude Code, Antigravity, and Codex in 30 seconds.

import readline from 'node:readline';
import { compile, calculateEconomics } from '../src/compiler/index.mjs';

const TOOLS = [
  {
    name: 'ruta_check',
    description: 'Verify Ruta (.ruta) code for OWASP security (SQLi, XSS, SSRF, Path Traversal, Capabilities) and return structured JSON diagnostics with exact fixes.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string', description: 'Ruta source code' } },
      required: ['code'],
    },
  },
  {
    name: 'ruta_compile',
    description: 'Compile verified Ruta (.ruta) source code into strict, ejectable TypeScript or Go.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Ruta source code' },
        target: { type: 'string', enum: ['ts', 'go'], description: 'Compilation target: ts (default) or go' },
      },
      required: ['code'],
    },
  },
  {
    name: 'ruta_economics',
    description: 'Calculate token reduction and estimated 10x AI-agent cost savings for given Ruta code.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Ruta source code' },
        tasksPerMonth: { type: 'number', description: 'Monthly agent tasks (default 1000)' },
      },
      required: ['code'],
    },
  },
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on('line', (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }

  const { id, method, params } = req;

  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'ruta-mcp', version: '0.2.0' },
      },
    });
    return;
  }

  if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    const args = params?.arguments || {};
    let payload;

    if (toolName === 'ruta_check') {
      const res = compile(args.code || '');
      payload = { ok: res.ok, diagnostics: res.diagnostics, securityReport: res.securityReport };
    } else if (toolName === 'ruta_compile') {
      payload = compile(args.code || '', { target: args.target || 'ts' });
    } else if (toolName === 'ruta_economics') {
      const res = compile(args.code || '');
      payload = calculateEconomics({
        elangueCode: args.code || '',
        compiledTsCode: res.typescript || '',
        tasksPerMonth: args.tasksPerMonth || 1000,
      });
    } else {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } });
      return;
    }

    send({
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] },
    });
  }
});
