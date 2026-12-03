/**
 * npm run check:auth — every server entry point checks the user first (plan 03).
 *
 * Server actions are public endpoints, and the proxy is only an optimistic gate,
 * so each one must start with `await requireUserId()`. This makes the rule something
 * the build proves instead of something we remember. It checks:
 *   - every exported function in a file that starts with "use server";
 *   - every inline server action (a function whose body starts with "use server");
 *   - every exported HTTP method (GET, POST…) in a route.ts.
 * "First" means the first statement: `await requireUserId()`,
 * `const userId = await requireUserId()`, or the same with `requireWorkspace()` (plan 19),
 * which calls `auth.protect()` the same way and adds the active workspace.
 *
 * Uses the TypeScript compiler the project already has; no extra dependency.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import ts from "typescript";

const ROOTS = ["app", "lib", "components"];
const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

function* sourceFiles(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* sourceFiles(path);
    else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) yield path;
  }
}

const isUseServer = (statement) =>
  statement !== undefined &&
  ts.isExpressionStatement(statement) &&
  ts.isStringLiteral(statement.expression) &&
  statement.expression.text === "use server";

const isExported = (node) => ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;

/** The calls that check the session first (both run `auth.protect()`, lib/auth.ts). */
const SESSION_CHECKS = new Set(["requireUserId", "requireWorkspace"]);

/** Does this function body start (after an optional "use server") with `await requireUserId()` or `requireWorkspace()`? */
function checksUserFirst(body) {
  if (!body || !ts.isBlock(body)) return false; // `async () => expr` can't check anything first
  const statements = [...body.statements];
  if (isUseServer(statements[0])) statements.shift();
  const first = statements[0];
  if (!first) return false;

  let expression;
  if (ts.isExpressionStatement(first)) expression = first.expression;
  else if (ts.isVariableStatement(first) && first.declarationList.declarations.length === 1) {
    expression = first.declarationList.declarations[0].initializer;
  }
  return (
    expression !== undefined &&
    ts.isAwaitExpression(expression) &&
    ts.isCallExpression(expression.expression) &&
    ts.isIdentifier(expression.expression.expression) &&
    SESSION_CHECKS.has(expression.expression.expression.text)
  );
}

const isFunction = (node) =>
  node !== undefined && (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node));

/** The module's exported functions as [name, function node, position]. */
function exportedFunctions(file) {
  const found = [];
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement) && isExported(statement)) {
      found.push([statement.name?.text ?? "default", statement, statement]);
    } else if (ts.isVariableStatement(statement) && isExported(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        found.push([declaration.name.getText(file), declaration.initializer, declaration]);
      }
    } else if (ts.isExportAssignment(statement)) {
      found.push(["default", statement.expression, statement]);
    } else if (ts.isExportDeclaration(statement)) {
      found.push(["export { … }", undefined, statement]);
    }
  }
  return found;
}

const failures = [];
let actions = 0;
let handlers = 0;

for (const root of ROOTS) {
  for (const path of sourceFiles(root)) {
    const text = readFileSync(path, "utf8");
    if (!text.includes("use server") && basename(path) !== "route.ts") continue;

    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const where = (node) => `${path}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`;
    const check = (name, fn, node, kind) => {
      if (!isFunction(fn)) failures.push(`${where(node)}  ${name}: can't verify (${kind} must be a function declared here)`);
      else if (!checksUserFirst(fn.body)) failures.push(`${where(node)}  ${name}: first statement must be \`await requireUserId()\` or \`requireWorkspace()\``);
    };

    // A whole file of server actions.
    if (isUseServer(file.statements[0])) {
      for (const [name, fn, node] of exportedFunctions(file)) {
        actions++;
        check(name, fn, node, "server action");
      }
    }

    // Route handlers.
    if (basename(path) === "route.ts") {
      for (const [name, fn, node] of exportedFunctions(file)) {
        if (!HTTP_METHODS.has(name)) continue;
        handlers++;
        check(name, fn, node, "route handler");
      }
    }

    // Inline server actions, e.g. <form action={async () => { "use server"; … }}>.
    const visit = (node) => {
      if (isFunction(node) && node.body && ts.isBlock(node.body) && isUseServer(node.body.statements[0])) {
        actions++;
        if (!checksUserFirst(node.body)) failures.push(`${where(node)}  inline server action: first statement after "use server" must be \`await requireUserId()\``);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
}

if (failures.length > 0) {
  console.error(`check:auth failed. These entry points don't check the user first:\n${failures.map((f) => `  ${f}`).join("\n")}`);
  process.exit(1);
}
console.log(`check:auth ok: ${actions} server action(s) and ${handlers} route handler(s), each starts with requireUserId() or requireWorkspace().`);
