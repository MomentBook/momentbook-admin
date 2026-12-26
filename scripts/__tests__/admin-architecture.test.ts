import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Conventions of the tests that lint cannot express. Layer and import rules
// live in eslint.boundaries.mjs.

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const TESTS = path.join(ROOT, "scripts/__tests__");

type SourceModule = {
  /** What it imports at runtime; type-only imports are erased. */
  imports: string[];
  /** What it names in `vi.mock` and `vi.doMock`. */
  mocks: string[];
};

const modules = new Map<string, SourceModule>();

/** `import type`, and an import or re-export whose every name says `type`. */
function isTypeOnly(node: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  const clause = ts.isImportDeclaration(node) ? node.importClause : node;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;

  const names = ts.isImportClause(clause)
    ? clause.name
      ? undefined
      : clause.namedBindings
    : clause.exportClause;
  return (
    names !== undefined &&
    (ts.isNamedImports(names) || ts.isNamedExports(names)) &&
    names.elements.length > 0 &&
    names.elements.every((name) => name.isTypeOnly)
  );
}

function readModule(file: string): SourceModule {
  const known = modules.get(file);
  if (known) return known;

  const found: SourceModule = { imports: [], mocks: [] };
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest);

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (!isTypeOnly(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        found.imports.push(node.moduleSpecifier.text);
      }
    } else if (ts.isCallExpression(node)) {
      const [target, ...rest] = node.arguments;
      if (/^vi\.(?:mock|doMock)$/.test(node.expression.getText(source))) {
        // `vi.mock(import("@/x"))` names the module; it does not load it.
        const named = target && ts.isCallExpression(target) ? target.arguments[0] : target;
        found.mocks.push(named && ts.isStringLiteralLike(named) ? named.text : node.getText(source));
        return rest.forEach(visit);
      }
      if (
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        target &&
        ts.isStringLiteralLike(target)
      ) {
        found.imports.push(target.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);

  modules.set(file, found);
  return found;
}

/** The file an `@/` or relative specifier names, the package's own name for
 * any other, and `null` when no such file exists. */
function resolve(fromFile: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(ROOT, "src", specifier.slice(2))
    : specifier.startsWith(".")
      ? path.join(path.dirname(fromFile), specifier)
      : null;

  if (base === null) return specifier;

  return (
    ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
      .map((ending) => `${base}${ending}`)
      .find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile()) ?? null
  );
}

/** Every file and package the test loads. A mocked module is reached but
 * taken as never run, so what only it imports is not: a mock that keeps part
 * of the real module, with one of its own imports mocked too, would need more
 * than this. */
function reach(testFile: string, mocked: ReadonlySet<string | null>): Set<string> {
  const reached = new Set<string>();
  // The test's own import of a module it mocks says nothing about its code.
  const queue = readModule(testFile)
    .imports.map((specifier) => resolve(testFile, specifier))
    .filter((target) => !mocked.has(target));

  for (let target = queue.pop(); target !== undefined; target = queue.pop()) {
    if (target === null || reached.has(target)) continue;
    reached.add(target);

    if (!mocked.has(target) && path.isAbsolute(target) && /\.tsx?$/.test(target)) {
      const file = target;
      queue.push(...readModule(file).imports.map((specifier) => resolve(file, specifier)));
    }
  }

  return reached;
}

describe("the tests", () => {
  // vitest says nothing about a mock of a module that does not exist or that
  // nothing loads: the real code runs, or the mock is left over.
  it("points every vi.mock at a module the code under test imports", () => {
    const problems: string[] = [];
    let checked = 0;

    const testFiles = fs
      .readdirSync(TESTS, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.test\.tsx?$/.test(file));

    for (const name of testFiles) {
      const file = path.join(TESTS, name);
      const { mocks } = readModule(file);
      const targets = mocks.map((specifier) => resolve(file, specifier));
      const reached = reach(file, new Set(targets));

      targets.forEach((target, index) => {
        checked += 1;
        if (target === null) {
          problems.push(`${name}: ${mocks[index]} does not exist`);
        } else if (!reached.has(target)) {
          problems.push(`${name}: nothing under test imports ${mocks[index]}`);
        }
      });
    }

    expect(problems).toEqual([]);
    // A reader that finds no mock would pass on nothing.
    expect(checked).toBeGreaterThan(0);
    // It parses every test and what it loads: over the default 5 s on a busy machine.
  }, 30_000);
});
