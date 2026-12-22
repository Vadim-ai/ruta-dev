// Ruta v0.2 Lexer — zero dependencies, works in Node.js and Browser

const KEYWORDS = new Set([
  'import',
  'from',
  'type',
  'fn',
  'crud',
  'auth',
  'uses',
  'limit',
  'require',
  'ensure',
  'return',
  'if',
  'else',
  'match',
  'for',
  'in',
  'route',
  'test',
  'assert',
  'true',
  'false',
  'and',
  'or',
  'not',
]);

export function tokenize(source) {
  const tokens = [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const indentStack = [0];

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx];
    const lineNum = lineIdx + 1;

    const trimmed = rawLine.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }

    let spaces = 0;
    while (spaces < rawLine.length && (rawLine[spaces] === ' ' || rawLine[spaces] === '\t')) {
      spaces += rawLine[spaces] === '\t' ? 2 : 1;
    }

    const currentIndent = indentStack[indentStack.length - 1];
    if (spaces > currentIndent) {
      indentStack.push(spaces);
      tokens.push({ type: 'INDENT', value: '', line: lineNum, col: 1 });
    } else if (spaces < currentIndent) {
      while (indentStack.length > 1 && spaces < indentStack[indentStack.length - 1]) {
        indentStack.pop();
        tokens.push({ type: 'DEDENT', value: '', line: lineNum, col: 1 });
      }
    }

    let i = spaces;
    while (i < rawLine.length) {
      const ch = rawLine[i];
      const col = i + 1;

      if (ch === ' ' || ch === '\t') {
        i++;
        continue;
      }

      if (ch === '#') {
        break;
      }

      // Two-char operators
      const two = rawLine.slice(i, i + 2);
      if (two === '->' || two === '=>' || two === '??' || two === '==' || two === '!=' || two === '<=' || two === '>=') {
        tokens.push({ type: 'OP', value: two, line: lineNum, col });
        i += 2;
        continue;
      }

      if ('(){}[]:,.|?<>+-*/='.includes(ch)) {
        const type = '+-*/=<>|?'.includes(ch) ? 'OP' : 'PUNC';
        tokens.push({ type, value: ch, line: lineNum, col });
        i++;
        continue;
      }

      if (ch === '"' || ch === "'") {
        const quote = ch;
        let str = '';
        i++;
        let closed = false;
        while (i < rawLine.length) {
          if (rawLine[i] === '\\' && i + 1 < rawLine.length) {
            str += rawLine[i] + rawLine[i + 1];
            i += 2;
            continue;
          }
          if (rawLine[i] === quote) {
            closed = true;
            i++;
            break;
          }
          str += rawLine[i];
          i++;
        }
        if (!closed) {
          throw {
            code: 'SYNTAX_UNTERMINATED_STRING',
            line: lineNum,
            col,
            message: 'Unterminated string literal',
            fix: `Close the string with ${quote}`,
          };
        }
        tokens.push({ type: 'STRING', value: str, quote, line: lineNum, col });
        continue;
      }

      if (ch >= '0' && ch <= '9') {
        let num = '';
        while (i < rawLine.length && ((rawLine[i] >= '0' && rawLine[i] <= '9') || rawLine[i] === '.')) {
          num += rawLine[i];
          i++;
        }
        let unit = '';
        while (i < rawLine.length && /[a-zA-Z]/.test(rawLine[i])) {
          unit += rawLine[i];
          i++;
        }
        tokens.push({ type: unit ? 'QUANTITY' : 'NUMBER', value: num + unit, num, unit, line: lineNum, col });
        continue;
      }

      if (/[a-zA-Z_]/.test(ch)) {
        let id = '';
        while (i < rawLine.length && /[a-zA-Z0-9_]/.test(rawLine[i])) {
          id += rawLine[i];
          i++;
        }
        // Reject unbounded `while` loops explicitly for DoS safety
        if (id === 'while') {
          throw {
            code: 'UNSAFE_LOOP',
            line: lineNum,
            col,
            message: `Unbounded 'while' loops are forbidden in Ruta (prevents infinite-loop DoS)`,
            fix: `Use bounded 'for item in items:' instead`,
          };
        }
        tokens.push({
          type: KEYWORDS.has(id) ? 'KEYWORD' : 'IDENT',
          value: id,
          line: lineNum,
          col,
        });
        continue;
      }

      throw {
        code: 'SYNTAX_UNEXPECTED_CHAR',
        line: lineNum,
        col,
        message: `Unexpected character '${ch}'`,
        fix: `Remove invalid character '${ch}'`,
      };
    }

    tokens.push({ type: 'NEWLINE', value: '\n', line: lineNum, col: rawLine.length + 1 });
  }

  while (indentStack.length > 1) {
    indentStack.pop();
    tokens.push({ type: 'DEDENT', value: '', line: lines.length, col: 1 });
  }

  tokens.push({ type: 'EOF', value: '', line: lines.length, col: 1 });
  return tokens;
}
