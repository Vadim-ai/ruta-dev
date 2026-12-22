// Ruta v0.2 Security & Type Checker
// Enforces: OWASP Top-10 protection (SQLi, XSS, SSRF, Path Traversal), Capabilities, Routes, Match exhaustiveness

const BANNED_FUNCTIONS = new Set(['eval', 'exec', 'Function', 'require', 'setTimeout', 'setInterval']);
const SANITIZER_MODULES = new Set(['parse', 'sanitize', 'crypto', 'jwt']);
const VALID_HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

const CAPABILITY_REQUIREMENTS = {
  'db.one': 'db.read',
  'db.many': 'db.read',
  'db.query': 'db.read',
  'db.get': 'db.read',
  'db.exec': 'db.write',
  'db.insert': 'db.write',
  'db.update': 'db.write',
  'db.delete': 'db.write',
  'http.get': 'http.get',
  'http.post': 'http.post',
  'http.put': 'http.post',
  'http.delete': 'http.post',
  'fs.read': 'fs.read',
  'fs.write': 'fs.write',
  'env.get': 'env.read',
  'cache.get': 'cache.read',
  'cache.set': 'cache.write',
  'cache.del': 'cache.write',
  'queue.push': 'queue.write',
  'queue.pop': 'queue.read',
  'shell.run': 'shell.exec',
};

const SINK_RISK_CATEGORY = {
  'db.one': { code: 'TAINT_VIOLATION', risk: 'SQL Injection', hint: 'parse.uuid(...) or sanitize.text(...)' },
  'db.many': { code: 'TAINT_VIOLATION', risk: 'SQL Injection', hint: 'parse.uuid(...) or sanitize.text(...)' },
  'db.query': { code: 'TAINT_VIOLATION', risk: 'SQL Injection', hint: 'parse.uuid(...) or sanitize.text(...)' },
  'db.exec': { code: 'TAINT_VIOLATION', risk: 'SQL Injection', hint: 'parse.uuid(...) or sanitize.text(...)' },
  'db.insert': { code: 'TAINT_VIOLATION', risk: 'SQL Injection', hint: 'sanitize.text(...)' },
  'db.update': { code: 'TAINT_VIOLATION', risk: 'SQL Injection', hint: 'sanitize.text(...)' },
  'db.delete': { code: 'TAINT_VIOLATION', risk: 'SQL Injection', hint: 'parse.uuid(...)' },
  'html.raw': { code: 'XSS_RISK', risk: 'Cross-Site Scripting (XSS)', hint: 'sanitize.html(...)' },
  'http.get': { code: 'SSRF_RISK', risk: 'SSRF (Server-Side Request Forgery)', hint: 'sanitize.url(...)' },
  'http.post': { code: 'SSRF_RISK', risk: 'SSRF (Server-Side Request Forgery)', hint: 'sanitize.url(...)' },
  'fs.read': { code: 'PATH_TRAVERSAL_RISK', risk: 'Path Traversal', hint: 'sanitize.path(...)' },
  'fs.write': { code: 'PATH_TRAVERSAL_RISK', risk: 'Path Traversal', hint: 'sanitize.path(...)' },
  'shell.run': { code: 'CMD_INJECTION_RISK', risk: 'Command Injection', hint: 'Avoid shell or validate with parse.enum(...)' },
};

const SQL_KEYWORD_RE = /\b(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER)\b/i;

function calleePath(expr) {
  if (expr.kind === 'Ident') return expr.name;
  if (expr.kind === 'MemberExpr') {
    const left = calleePath(expr.object);
    return left ? `${left}.${expr.property}` : null;
  }
  return null;
}

function isUntrustedType(typeExpr) {
  if (!typeExpr) return false;
  if (typeExpr.kind === 'NamedType') {
    if (typeExpr.name === 'Untrusted') return true;
    return typeExpr.args.some(isUntrustedType);
  }
  if (typeExpr.kind === 'UnionType') {
    return typeExpr.members.some(isUntrustedType);
  }
  return false;
}

function containsAnyType(typeExpr) {
  if (!typeExpr) return null;
  if (typeExpr.kind === 'NamedType') {
    if (typeExpr.name === 'any') return typeExpr;
    for (const arg of typeExpr.args) {
      const found = containsAnyType(arg);
      if (found) return found;
    }
  }
  if (typeExpr.kind === 'UnionType') {
    for (const m of typeExpr.members) {
      const found = containsAnyType(m);
      if (found) return found;
    }
  }
  if (typeExpr.kind === 'ObjectType') {
    for (const f of typeExpr.fields) {
      const found = containsAnyType(f.type);
      if (found) return found;
    }
  }
  return null;
}

export function checkProgram(ast) {
  const diagnostics = [];
  const fnNames = new Set(ast.body.filter((d) => d.kind === 'FnDecl').map((d) => d.name));
  const securityReport = {
    functionsChecked: 0,
    routesChecked: 0,
    testsChecked: 0,
    contractsChecked: 0,
    importsCount: 0,
    taintSources: 0,
    sanitizersUsed: 0,
    capabilitiesDeclared: [],
    limitsDeclared: [],
  };

  for (const decl of ast.body) {
    if (decl.kind === 'ImportDecl') {
      securityReport.importsCount++;
      if (!decl.source.endsWith('.ruta')) {
        diagnostics.push({
          code: 'INVALID_IMPORT',
          severity: 'error',
          line: decl.line,
          col: decl.col,
          message: `Only local '.ruta' module imports are allowed, got '${decl.source}'`,
          fix: `Import a relative .ruta file, e.g. import "./auth.ruta"`,
        });
      }
    } else if (decl.kind === 'TypeDecl') {
      const anyNode = containsAnyType(decl.typeExpr);
      if (anyNode) {
        diagnostics.push({
          code: 'UNSAFE_TYPE_ANY',
          severity: 'error',
          line: anyNode.line,
          col: anyNode.col,
          message: `Type 'any' is forbidden in Ruta (disables static safety)`,
          fix: `Use an explicit type, union type, or Untrusted<str>`,
        });
      }
    } else if (decl.kind === 'FnDecl') {
      securityReport.functionsChecked++;
      checkFunction(decl, diagnostics, securityReport);
    } else if (decl.kind === 'CrudDecl') {
      securityReport.functionsChecked += 4;
      securityReport.routesChecked += 4;
      const anyNode = containsAnyType(decl.schema);
      if (anyNode) {
        diagnostics.push({
          code: 'UNSAFE_TYPE_ANY',
          severity: 'error',
          line: anyNode.line,
          col: anyNode.col,
          message: `CRUD schema '${decl.entity}' uses forbidden type 'any'`,
          fix: `Use explicit field types like Uuid, str, int, float, bool`,
        });
      }
      const capNames = new Set(decl.uses.map((c) => c.name));
      for (const c of decl.uses) {
        securityReport.capabilitiesDeclared.push({
          fn: `crud:${decl.entity}`,
          capability: c.scope ? `${c.name}<${c.scope}>` : c.name,
        });
      }
      if (!capNames.has('db.read') || !capNames.has('db.write')) {
        diagnostics.push({
          code: 'CAPABILITY_DENIED',
          severity: 'error',
          line: decl.line,
          col: decl.col,
          message: `crud '${decl.entity}' must explicitly declare both 'db.read' and 'db.write' in 'uses'`,
          fix: `Add 'uses db.read<${decl.entity}>, db.write<${decl.entity}>' under crud`,
        });
      }
      if (!decl.auth) {
        diagnostics.push({
          code: 'CRUD_AUTH_REQUIRED',
          severity: 'error',
          line: decl.line,
          col: decl.col,
          message: `crud '${decl.entity}' requires explicit 'auth' policy (prevents accidental IDOR / open DELETE)`,
          fix: `Add 'auth role="admin"' (or 'auth owner' / 'auth public') under crud`,
        });
      }
    } else if (decl.kind === 'RouteDecl') {
      securityReport.routesChecked++;
      if (!VALID_HTTP_METHODS.has(decl.method)) {
        diagnostics.push({
          code: 'INVALID_HTTP_METHOD',
          severity: 'error',
          line: decl.line,
          col: decl.col,
          message: `Unsupported HTTP method '${decl.method}' in route`,
          fix: `Use one of: GET, POST, PUT, PATCH, DELETE`,
        });
      }
      if (!fnNames.has(decl.handler)) {
        diagnostics.push({
          code: 'ROUTE_HANDLER_NOT_FOUND',
          severity: 'error',
          line: decl.line,
          col: decl.col,
          message: `Route handler '${decl.handler}' is not defined in this module`,
          fix: `Define 'fn ${decl.handler}(...)' before exposing it in a route`,
        });
      }
    } else if (decl.kind === 'TestDecl') {
      securityReport.testsChecked++;
    }
  }

  return {
    ok: diagnostics.filter((d) => d.severity === 'error').length === 0,
    diagnostics,
    securityReport,
  };
}

function checkFunction(fn, diagnostics, securityReport) {
  const taintedVars = new Map();
  const declaredCaps = new Set(fn.uses.map((c) => c.name));

  for (const c of fn.uses) {
    securityReport.capabilitiesDeclared.push({
      fn: fn.name,
      capability: c.scope ? `${c.name}<${c.scope}>` : c.name,
    });
  }
  if (Object.keys(fn.limits).length > 0) {
    securityReport.limitsDeclared.push({ fn: fn.name, limits: fn.limits });
  }

  for (const param of fn.params) {
    const anyNode = containsAnyType(param.type);
    if (anyNode) {
      diagnostics.push({
        code: 'UNSAFE_TYPE_ANY',
        severity: 'error',
        line: anyNode.line,
        col: anyNode.col,
        message: `Parameter '${param.name}' uses forbidden type 'any'`,
        fix: `Replace 'any' with Untrusted<str> or an explicit record type`,
      });
    }
    if (isUntrustedType(param.type)) {
      taintedVars.set(param.name, param.name);
      securityReport.taintSources++;
    }
  }

  function checkStmt(stmt) {
    if (stmt.kind === 'AssignStmt') {
      const res = checkExpr(stmt.value);
      if (res.tainted) {
        taintedVars.set(stmt.name, res.taintSource);
      } else {
        taintedVars.delete(stmt.name);
      }
    } else if (stmt.kind === 'ReturnStmt' || stmt.kind === 'AssertStmt') {
      checkExpr(stmt.expr);
    } else if (stmt.kind === 'ExprStmt') {
      checkExpr(stmt.expr);
    } else if (stmt.kind === 'IfStmt') {
      checkExpr(stmt.cond);
      checkBlock(stmt.thenBranch);
      if (stmt.elseBranch) checkBlock(stmt.elseBranch);
    } else if (stmt.kind === 'ForStmt') {
      const iterRes = checkExpr(stmt.iterable);
      if (iterRes.tainted) {
        taintedVars.set(stmt.item, iterRes.taintSource);
      }
      checkBlock(stmt.body);
      if (iterRes.tainted) taintedVars.delete(stmt.item);
    } else if (stmt.kind === 'MatchStmt') {
      checkExpr(stmt.subject);
      const hasWildcard = stmt.arms.some((a) => a.pattern.kind === 'Wildcard');
      if (!hasWildcard) {
        diagnostics.push({
          code: 'MATCH_NON_EXHAUSTIVE',
          severity: 'error',
          line: stmt.line,
          col: stmt.col,
          message: `'match' block must include a fallback '_' arm to guarantee exhaustiveness`,
          fix: `Add '_ => return err(InvalidCase)' as the last arm of match`,
        });
      }
      for (const arm of stmt.arms) {
        checkStmt(arm.body);
      }
    }
  }

  function checkBlock(stmts) {
    for (const s of stmts) checkStmt(s);
  }

  function checkExpr(expr) {
    if (!expr) return { tainted: false };

    switch (expr.kind) {
      case 'Ident': {
        if (BANNED_FUNCTIONS.has(expr.name)) {
          diagnostics.push({
            code: 'UNSAFE_CONSTRUCT',
            severity: 'error',
            line: expr.line,
            col: expr.col,
            message: `'${expr.name}' is banned in Ruta (prevents code injection)`,
            fix: `Remove '${expr.name}' and use safe typed functions instead`,
          });
        }
        if (taintedVars.has(expr.name)) {
          return { tainted: true, taintSource: taintedVars.get(expr.name), varName: expr.name };
        }
        return { tainted: false };
      }

      case 'StringLit':
      case 'NumberLit':
      case 'BoolLit':
        return { tainted: false };

      case 'UnaryExpr':
      case 'TryExpr':
        return checkExpr(expr.expr);

      case 'MemberExpr':
        return checkExpr(expr.object);

      case 'BinaryExpr': {
        const left = checkExpr(expr.left);
        const right = checkExpr(expr.right);

        if (expr.op === '+') {
          const leftSql = expr.left.kind === 'StringLit' && SQL_KEYWORD_RE.test(expr.left.value);
          const rightSql = expr.right.kind === 'StringLit' && SQL_KEYWORD_RE.test(expr.right.value);
          if (leftSql || rightSql) {
            diagnostics.push({
              code: 'SQL_INJECTION_RISK',
              severity: 'error',
              line: expr.line,
              col: expr.col,
              message: `Dynamic string concatenation inside SQL query is forbidden`,
              fix: `Use parameterized query placeholders ($1, $2): db.one("SELECT ... WHERE id = $1", clean_id)`,
            });
          }
        }

        if (left.tainted) return left;
        if (right.tainted) return right;
        return { tainted: false };
      }

      case 'ObjectLit': {
        let taint = { tainted: false };
        for (const e of expr.entries) {
          const r = checkExpr(e.value);
          if (r.tainted) taint = r;
        }
        return taint;
      }

      case 'ListLit': {
        let taint = { tainted: false };
        for (const item of expr.items) {
          const r = checkExpr(item);
          if (r.tainted) taint = r;
        }
        return taint;
      }

      case 'CallExpr': {
        const path = calleePath(expr.callee);

        if (path && BANNED_FUNCTIONS.has(path)) {
          diagnostics.push({
            code: 'UNSAFE_CONSTRUCT',
            severity: 'error',
            line: expr.line,
            col: expr.col,
            message: `Dynamic execution '${path}()' is forbidden in Ruta`,
            fix: `Replace '${path}()' with static typed logic`,
          });
        }

        if (path && CAPABILITY_REQUIREMENTS[path]) {
          const requiredCap = CAPABILITY_REQUIREMENTS[path];
          if (!declaredCaps.has(requiredCap)) {
            diagnostics.push({
              code: 'CAPABILITY_DENIED',
              severity: 'error',
              line: expr.line,
              col: expr.col,
              message: `Function '${fn.name}' calls '${path}' without declaring capability '${requiredCap}'`,
              fix: `Add 'uses ${requiredCap}<...>' to the header of fn '${fn.name}'`,
            });
          }
        }

        const argResults = expr.args.map((a) => checkExpr(a));

        const mod = path ? path.split('.')[0] : null;
        if (mod && SANITIZER_MODULES.has(mod)) {
          securityReport.sanitizersUsed++;
          return { tainted: false };
        }

        if (path && SINK_RISK_CATEGORY[path]) {
          const sinkInfo = SINK_RISK_CATEGORY[path];
          for (let i = 0; i < argResults.length; i++) {
            if (argResults[i].tainted) {
              const src = argResults[i].varName || argResults[i].taintSource;
              diagnostics.push({
                code: sinkInfo.code,
                severity: 'error',
                line: expr.args[i].line,
                col: expr.args[i].col,
                message: `${sinkInfo.risk}: untrusted value '${src}' cannot be passed directly to '${path}'`,
                fix: `Sanitize first using ${sinkInfo.hint}`,
              });
            }
          }
        }

        const firstTainted = argResults.find((r) => r.tainted);
        return firstTainted || { tainted: false };
      }

      default:
        return { tainted: false };
    }
  }

  if (fn.requires && fn.requires.length > 0) {
    for (const reqExpr of fn.requires) {
      securityReport.contractsChecked++;
      checkExpr(reqExpr);
    }
  }
  if (fn.ensures && fn.ensures.length > 0) {
    for (const ensExpr of fn.ensures) {
      securityReport.contractsChecked++;
      checkExpr(ensExpr);
    }
  }

  checkBlock(fn.body);
}
