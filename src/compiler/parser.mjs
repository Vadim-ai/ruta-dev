// Ruta v0.2 Recursive Descent Parser
// Supports: type, fn, uses, limit, route, test, match, for-in, if/else, assert, ?, ??

export function parse(tokens) {
  let pos = 0;

  const peek = (offset = 0) => tokens[pos + offset] || tokens[tokens.length - 1];
  const next = () => tokens[pos++];

  function expect(type, value = null) {
    const tok = peek();
    if (tok.type !== type || (value !== null && tok.value !== value)) {
      const expected = value ? `'${value}'` : type;
      throw {
        code: 'SYNTAX_ERROR',
        line: tok.line,
        col: tok.col,
        message: `Expected ${expected}, got '${tok.value || tok.type}'`,
        fix: `Replace '${tok.value || tok.type}' with ${expected}`,
      };
    }
    return next();
  }

  function match(type, value = null) {
    const tok = peek();
    if (tok.type === type && (value === null || tok.value === value)) {
      return next();
    }
    return null;
  }

  function skipNewlines() {
    while (peek().type === 'NEWLINE') next();
  }

  function parseProgram() {
    const body = [];
    skipNewlines();
    while (peek().type !== 'EOF') {
      const tok = peek();
      if (tok.type === 'KEYWORD' && tok.value === 'import') {
        body.push(parseImportDecl());
      } else if (tok.type === 'KEYWORD' && tok.value === 'type') {
        body.push(parseTypeDecl());
      } else if (tok.type === 'KEYWORD' && tok.value === 'fn') {
        body.push(parseFnDecl());
      } else if (tok.type === 'KEYWORD' && tok.value === 'crud') {
        body.push(parseCrudDecl());
      } else if (tok.type === 'KEYWORD' && tok.value === 'route') {
        body.push(parseRouteDecl());
      } else if (tok.type === 'KEYWORD' && tok.value === 'test') {
        body.push(parseTestDecl());
      } else {
        throw {
          code: 'SYNTAX_TOP_LEVEL',
          line: tok.line,
          col: tok.col,
          message: `Only 'import', 'type', 'fn', 'crud', 'route', and 'test' declarations are allowed at top-level (no global mutable state), got '${tok.value}'`,
          fix: `Wrap logic inside a 'fn', 'crud', 'route', or 'test' declaration`,
        };
      }
      skipNewlines();
    }
    return { kind: 'Program', body };
  }

  function parseImportDecl() {
    const start = expect('KEYWORD', 'import');
    let names = null;
    if (match('PUNC', '{')) {
      names = [];
      while (!(peek().type === 'PUNC' && peek().value === '}')) {
        names.push(expect('IDENT').value);
        if (!match('PUNC', ',')) break;
      }
      expect('PUNC', '}');
      expect('KEYWORD', 'from');
    }
    const source = expect('STRING').value;
    skipNewlines();
    return { kind: 'ImportDecl', names, source, line: start.line, col: start.col };
  }

  function parseCrudDecl() {
    const start = expect('KEYWORD', 'crud');
    const basePath = expect('STRING').value;
    expect('OP', '->');
    const entity = expect('IDENT').value;
    const schema = parseSingleType(); // ObjectType { id: Uuid, ... }
    skipNewlines();

    const uses = [];
    const limits = {};
    let auth = null;

    if (match('INDENT')) {
      while (peek().type !== 'DEDENT' && peek().type !== 'EOF') {
        if (match('KEYWORD', 'uses')) {
          do {
            uses.push(parseCapability());
          } while (match('PUNC', ','));
          skipNewlines();
        } else if (match('KEYWORD', 'limit')) {
          do {
            const key = expect('IDENT').value;
            expect('OP', '=');
            limits[key] = next().value;
          } while (match('PUNC', ','));
          skipNewlines();
        } else if (match('KEYWORD', 'auth')) {
          const authKey = expect('IDENT').value;
          if (match('OP', '=')) {
            const val = next().value;
            auth = { kind: authKey, value: val };
          } else {
            auth = { kind: authKey, value: true };
          }
          skipNewlines();
        } else {
          const bad = peek();
          throw {
            code: 'SYNTAX_CRUD_CLAUSE',
            line: bad.line,
            col: bad.col,
            message: `Expected 'uses', 'auth', or 'limit' in crud block, got '${bad.value}'`,
            fix: `Specify 'uses db.read<T>, db.write<T>', 'auth role="admin"', and 'limit time=500ms'`,
          };
        }
      }
      expect('DEDENT');
    }

    return {
      kind: 'CrudDecl',
      basePath,
      entity,
      schema,
      uses,
      auth,
      limits,
      line: start.line,
      col: start.col,
    };
  }

  function parseRouteDecl() {
    const start = expect('KEYWORD', 'route');
    const method = expect('IDENT').value.toUpperCase();
    const path = expect('STRING').value;
    expect('OP', '->');
    const handler = expect('IDENT').value;
    skipNewlines();
    return { kind: 'RouteDecl', method, path, handler, line: start.line, col: start.col };
  }

  function parseTestDecl() {
    const start = expect('KEYWORD', 'test');
    const name = expect('STRING').value;
    expect('PUNC', ':');
    skipNewlines();
    const body = parseBlock();
    return { kind: 'TestDecl', name, body, line: start.line, col: start.col };
  }

  function parseTypeDecl() {
    const start = expect('KEYWORD', 'type');
    const name = expect('IDENT').value;
    expect('OP', '=');
    const typeExpr = parseTypeExpr();
    skipNewlines();
    return { kind: 'TypeDecl', name, typeExpr, line: start.line, col: start.col };
  }

  function parseTypeExpr() {
    let left = parseSingleType();
    if (peek().type === 'OP' && peek().value === '|') {
      const members = [left];
      while (match('OP', '|')) {
        members.push(parseSingleType());
      }
      return { kind: 'UnionType', members, line: left.line, col: left.col };
    }
    return left;
  }

  function parseSingleType() {
    const tok = peek();
    if (tok.type === 'PUNC' && tok.value === '{') {
      next();
      const fields = [];
      while (!(peek().type === 'PUNC' && peek().value === '}')) {
        const fieldName = expect('IDENT').value;
        expect('PUNC', ':');
        const fieldType = parseTypeExpr();
        fields.push({ name: fieldName, type: fieldType });
        if (!match('PUNC', ',')) break;
      }
      expect('PUNC', '}');
      return { kind: 'ObjectType', fields, line: tok.line, col: tok.col };
    }

    if (tok.type === 'STRING') {
      next();
      return { kind: 'LiteralType', value: tok.value, line: tok.line, col: tok.col };
    }

    const nameTok = expect('IDENT');
    const args = [];
    if (match('OP', '<')) {
      while (!(peek().type === 'OP' && peek().value === '>')) {
        args.push(parseTypeExpr());
        if (!match('PUNC', ',')) break;
      }
      expect('OP', '>');
    }
    return { kind: 'NamedType', name: nameTok.value, args, line: nameTok.line, col: nameTok.col };
  }

  function parseFnDecl() {
    const start = expect('KEYWORD', 'fn');
    const name = expect('IDENT').value;
    expect('PUNC', '(');
    const params = [];
    while (!(peek().type === 'PUNC' && peek().value === ')')) {
      const pTok = expect('IDENT');
      expect('PUNC', ':');
      const pType = parseTypeExpr();
      params.push({ name: pTok.value, type: pType, line: pTok.line, col: pTok.col });
      if (!match('PUNC', ',')) break;
    }
    expect('PUNC', ')');

    let returnType = null;
    if (match('OP', '->')) {
      returnType = parseTypeExpr();
    }

    const uses = [];
    const limits = {};
    const requires = [];
    const ensures = [];

    if (!match('PUNC', ':')) {
      skipNewlines();
      if (match('INDENT')) {
        while (peek().type !== 'DEDENT' && peek().type !== 'EOF') {
          if (match('KEYWORD', 'uses')) {
            do {
              uses.push(parseCapability());
            } while (match('PUNC', ','));
            skipNewlines();
          } else if (match('KEYWORD', 'limit')) {
            do {
              const key = expect('IDENT').value;
              expect('OP', '=');
              const valTok = next();
              limits[key] = valTok.value;
            } while (match('PUNC', ','));
            skipNewlines();
          } else if (match('KEYWORD', 'require')) {
            requires.push(parseExpr());
            skipNewlines();
          } else if (match('KEYWORD', 'ensure')) {
            ensures.push(parseExpr());
            skipNewlines();
          } else {
            const bad = peek();
            throw {
              code: 'SYNTAX_HEADER_CLAUSE',
              line: bad.line,
              col: bad.col,
              message: `Expected 'uses', 'limit', 'require', or 'ensure' in function header, got '${bad.value}'`,
              fix: `Use 'uses <cap>', 'limit time=500ms', 'require <cond>', or 'ensure <cond>' before ':'`,
            };
          }
        }
        expect('DEDENT');
      }
      expect('PUNC', ':');
    }

    skipNewlines();
    const body = parseBlock();

    return {
      kind: 'FnDecl',
      name,
      params,
      returnType,
      uses,
      limits,
      requires,
      ensures,
      body,
      line: start.line,
      col: start.col,
    };
  }

  function parseCapability() {
    const mod = expect('IDENT');
    expect('PUNC', '.');
    const action = expect('IDENT');
    let scope = null;
    if (match('OP', '<')) {
      const sTok = next();
      scope = sTok.value;
      expect('OP', '>');
    }
    return {
      name: `${mod.value}.${action.value}`,
      module: mod.value,
      action: action.value,
      scope,
      line: mod.line,
      col: mod.col,
    };
  }

  function parseBlock() {
    expect('INDENT');
    const stmts = [];
    while (peek().type !== 'DEDENT' && peek().type !== 'EOF') {
      stmts.push(parseStmt());
      skipNewlines();
    }
    expect('DEDENT');
    return stmts;
  }

  function parseStmt() {
    const tok = peek();
    if (tok.type === 'KEYWORD' && tok.value === 'return') {
      next();
      const expr = parseExpr();
      skipNewlines();
      return { kind: 'ReturnStmt', expr, line: tok.line, col: tok.col };
    }

    if (tok.type === 'KEYWORD' && tok.value === 'assert') {
      next();
      const expr = parseExpr();
      skipNewlines();
      return { kind: 'AssertStmt', expr, line: tok.line, col: tok.col };
    }

    if (tok.type === 'KEYWORD' && tok.value === 'if') {
      next();
      const cond = parseExpr();
      expect('PUNC', ':');
      skipNewlines();
      const thenBranch = parseBlock();
      let elseBranch = null;
      skipNewlines();
      if (match('KEYWORD', 'else')) {
        expect('PUNC', ':');
        skipNewlines();
        elseBranch = parseBlock();
      }
      return { kind: 'IfStmt', cond, thenBranch, elseBranch, line: tok.line, col: tok.col };
    }

    if (tok.type === 'KEYWORD' && tok.value === 'for') {
      next();
      const item = expect('IDENT').value;
      expect('KEYWORD', 'in');
      const iterable = parseExpr();
      expect('PUNC', ':');
      skipNewlines();
      const body = parseBlock();
      return { kind: 'ForStmt', item, iterable, body, line: tok.line, col: tok.col };
    }

    if (tok.type === 'KEYWORD' && tok.value === 'match') {
      next();
      const subject = parseExpr();
      expect('PUNC', ':');
      skipNewlines();
      expect('INDENT');
      const arms = [];
      while (peek().type !== 'DEDENT' && peek().type !== 'EOF') {
        const patTok = peek();
        let pattern;
        if (patTok.type === 'IDENT' && patTok.value === '_') {
          next();
          pattern = { kind: 'Wildcard' };
        } else if (patTok.type === 'STRING') {
          next();
          pattern = { kind: 'StringLit', value: patTok.value };
        } else if (patTok.type === 'NUMBER') {
          next();
          pattern = { kind: 'NumberLit', value: Number(patTok.value) };
        } else if (patTok.type === 'KEYWORD' && (patTok.value === 'true' || patTok.value === 'false')) {
          next();
          pattern = { kind: 'BoolLit', value: patTok.value === 'true' };
        } else {
          const id = expect('IDENT');
          pattern = { kind: 'Ident', name: id.value };
        }
        expect('OP', '=>');
        const bodyStmt = parseStmt();
        arms.push({ pattern, body: bodyStmt, line: patTok.line, col: patTok.col });
        skipNewlines();
      }
      expect('DEDENT');
      return { kind: 'MatchStmt', subject, arms, line: tok.line, col: tok.col };
    }

    if (tok.type === 'IDENT' && peek(1).type === 'OP' && peek(1).value === '=') {
      const nameTok = next();
      next();
      const value = parseExpr();
      skipNewlines();
      return { kind: 'AssignStmt', name: nameTok.value, value, line: nameTok.line, col: nameTok.col };
    }

    const expr = parseExpr();
    skipNewlines();
    return { kind: 'ExprStmt', expr, line: tok.line, col: tok.col };
  }

  function parseExpr() {
    return parseCoalesce();
  }

  function parseCoalesce() {
    let left = parseOr();
    while (match('OP', '??')) {
      const right = parseOr();
      left = { kind: 'BinaryExpr', op: '??', left, right, line: left.line, col: left.col };
    }
    return left;
  }

  function parseOr() {
    let left = parseAnd();
    while (match('KEYWORD', 'or')) {
      const right = parseAnd();
      left = { kind: 'BinaryExpr', op: 'or', left, right, line: left.line, col: left.col };
    }
    return left;
  }

  function parseAnd() {
    let left = parseComparison();
    while (match('KEYWORD', 'and')) {
      const right = parseComparison();
      left = { kind: 'BinaryExpr', op: 'and', left, right, line: left.line, col: left.col };
    }
    return left;
  }

  function parseComparison() {
    let left = parseAdditive();
    while (peek().type === 'OP' && ['==', '!=', '<', '<=', '>', '>='].includes(peek().value)) {
      const op = next().value;
      const right = parseAdditive();
      left = { kind: 'BinaryExpr', op, left, right, line: left.line, col: left.col };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
      const op = next().value;
      const right = parseMultiplicative();
      left = { kind: 'BinaryExpr', op, left, right, line: left.line, col: left.col };
    }
    return left;
  }

  function parseMultiplicative() {
    let left = parseUnary();
    while (peek().type === 'OP' && (peek().value === '*' || peek().value === '/')) {
      const op = next().value;
      const right = parseUnary();
      left = { kind: 'BinaryExpr', op, left, right, line: left.line, col: left.col };
    }
    return left;
  }

  function parseUnary() {
    if (match('KEYWORD', 'not')) {
      const expr = parseUnary();
      return { kind: 'UnaryExpr', op: 'not', expr, line: expr.line, col: expr.col };
    }
    if (match('OP', '-')) {
      const expr = parseUnary();
      return { kind: 'UnaryExpr', op: '-', expr, line: expr.line, col: expr.col };
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let expr = parsePrimary();
    while (true) {
      if (match('PUNC', '.')) {
        const prop = expect('IDENT');
        expr = { kind: 'MemberExpr', object: expr, property: prop.value, line: expr.line, col: expr.col };
      } else if (match('PUNC', '(')) {
        const args = [];
        while (!(peek().type === 'PUNC' && peek().value === ')')) {
          args.push(parseExpr());
          if (!match('PUNC', ',')) break;
        }
        expect('PUNC', ')');
        expr = { kind: 'CallExpr', callee: expr, args, line: expr.line, col: expr.col };
      } else if (match('OP', '?')) {
        expr = { kind: 'TryExpr', expr, line: expr.line, col: expr.col };
      } else {
        break;
      }
    }
    return expr;
  }

  function parsePrimary() {
    const tok = peek();
    if (tok.type === 'STRING') {
      next();
      return { kind: 'StringLit', value: tok.value, line: tok.line, col: tok.col };
    }
    if (tok.type === 'NUMBER') {
      next();
      return { kind: 'NumberLit', value: Number(tok.value), line: tok.line, col: tok.col };
    }
    if (tok.type === 'KEYWORD' && (tok.value === 'true' || tok.value === 'false')) {
      next();
      return { kind: 'BoolLit', value: tok.value === 'true', line: tok.line, col: tok.col };
    }
    if (tok.type === 'IDENT') {
      next();
      return { kind: 'Ident', name: tok.value, line: tok.line, col: tok.col };
    }
    if (match('PUNC', '(')) {
      const expr = parseExpr();
      expect('PUNC', ')');
      return expr;
    }
    if (match('PUNC', '{')) {
      const entries = [];
      while (!(peek().type === 'PUNC' && peek().value === '}')) {
        const key = expect('IDENT').value;
        let value;
        if (match('PUNC', ':')) {
          value = parseExpr();
        } else {
          value = { kind: 'Ident', name: key, line: tok.line, col: tok.col };
        }
        entries.push({ key, value });
        if (!match('PUNC', ',')) break;
      }
      expect('PUNC', '}');
      return { kind: 'ObjectLit', entries, line: tok.line, col: tok.col };
    }
    if (match('PUNC', '[')) {
      const items = [];
      while (!(peek().type === 'PUNC' && peek().value === ']')) {
        items.push(parseExpr());
        if (!match('PUNC', ',')) break;
      }
      expect('PUNC', ']');
      return { kind: 'ListLit', items, line: tok.line, col: tok.col };
    }

    throw {
      code: 'SYNTAX_UNEXPECTED_TOKEN',
      line: tok.line,
      col: tok.col,
      message: `Unexpected token '${tok.value || tok.type}' in expression`,
      fix: `Check expression syntax near '${tok.value || tok.type}'`,
    };
  }

  return parseProgram();
}
