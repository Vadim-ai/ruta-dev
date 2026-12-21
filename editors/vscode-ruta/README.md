# Ruta Language Support for VS Code & Cursor

Syntax highlighting for **Ruta (`.ruta`)** — the AI-native backend language.

## Local Install (VS Code or Cursor)
Copy this folder into your editor extensions directory:
```bash
# VS Code
cp -r editors/vscode-ruta ~/.vscode/extensions/ruta-lang-vscode-0.3.0

# Cursor
cp -r editors/vscode-ruta ~/.cursor/extensions/ruta-lang-vscode-0.3.0
```
Reload your editor window and open any `.ruta` file.

## Package for Marketplace / Open VSX
```bash
cd editors/vscode-ruta
npx @vscode/vsce package
```
