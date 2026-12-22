// Ruta Privacy Shield v0.9 — Node.js CLI & Local Vault Helper
// Vault stays strictly local inside .ruta/shield-vault.json (never sent to any server).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { mask, unmask } from './index.mjs';

const DEFAULT_VAULT_PATH = '.ruta/shield-vault.json';

export function loadLocalVault(vaultPath = DEFAULT_VAULT_PATH) {
  const abs = resolve(vaultPath);
  if (!existsSync(abs)) return { version: 1, entries: {} };
  try {
    return JSON.parse(readFileSync(abs, 'utf8'));
  } catch {
    return { version: 1, entries: {} };
  }
}

export function saveLocalVault(vault, vaultPath = DEFAULT_VAULT_PATH) {
  const abs = resolve(vaultPath);
  const dir = dirname(abs);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(abs, JSON.stringify(vault, null, 2), 'utf8');
  return abs;
}

export function shieldFile(filePath, options = {}) {
  const abs = resolve(filePath);
  const raw = readFileSync(abs, 'utf8');
  const existingVault = options.mergeVault ? loadLocalVault(options.vaultPath) : undefined;
  const res = mask(raw, {
    style: options.style || 'brackets',
    customTerms: options.customTerms || [],
    vault: existingVault,
    policy: options.policy || null,
  });
  const savedVaultPath = saveLocalVault(res.vault, options.vaultPath || DEFAULT_VAULT_PATH);
  return { ...res, vaultPath: savedVaultPath };
}

export function restoreFile(filePath, vaultPath = DEFAULT_VAULT_PATH) {
  const abs = resolve(filePath);
  const aiText = readFileSync(abs, 'utf8');
  const vault = loadLocalVault(vaultPath);
  return unmask(aiText, vault);
}
