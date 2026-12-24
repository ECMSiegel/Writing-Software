import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// A ratchet (card B1): every `mutate` call in the app says `undo: true` or `undo: false`, or has its line in one of
// the lists in src/undo/undecided/. A card that decides calls deletes its list, so the lists only shrink. A call is
// written there as its file and the first 60 characters of its first argument, spaces collapsed.

const src = fileURLToPath(new URL("..", import.meta.url));
const lists = fileURLToPath(new URL("./undecided/", import.meta.url));
// A folder that is not there holds no file (Git keeps no empty folder).
const listFiles = () => (existsSync(lists) ? readdirSync(lists).filter((name) => !name.startsWith(".")) : []);

const bare = (node: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)
    ? bare(node.expression)
    : node;

/** An options object written out with `undo: true` or `undo: false`, or a choice between two of those. */
function says(node: ts.Expression): boolean {
  const options = bare(node);
  if (ts.isConditionalExpression(options)) return says(options.whenTrue) && says(options.whenFalse);
  if (!ts.isObjectLiteralExpression(options)) return false;
  let said = false;
  for (const property of options.properties) {
    // The last word wins, and a spread may carry one.
    if (ts.isSpreadAssignment(property)) said = false;
    else if (property.name?.getText() === "undo")
      said = ts.isPropertyAssignment(property) &&
        (property.initializer.kind === ts.SyntaxKind.TrueKeyword || property.initializer.kind === ts.SyntaxKind.FalseKeyword);
  }
  return said;
}

const binds = (name: ts.BindingName, wanted: string): boolean =>
  ts.isIdentifier(name)
    ? name.text === wanted
    : name.elements.some((element) => ts.isBindingElement(element) && binds(element.name, wanted));

function isParameter(node: ts.Expression | undefined): boolean {
  if (!node || !ts.isIdentifier(node)) return false;
  for (let at: ts.Node = node.parent; at; at = at.parent)
    if (ts.isFunctionLike(at) && at.parameters.some((p) => binds(p.name, node.text))) return true;
  return false;
}

/** A forwarder hands on the options argument of the function around it: the third, or (AppContext) the second with its change. */
const handsOn = ({ arguments: args }: ts.CallExpression) =>
  (args.length === 3 && isParameter(args[2])) || (args.length === 2 && isParameter(args[0]) && isParameter(args[1]));

/** The `mutate` calls in a source text (`mutate(`, `ctx.mutate(`, `binding.mutate(` and so on), and whether each is decided. */
function scan(file: string, text: string): { call: string; decided: boolean }[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: { call: string; decided: boolean }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const callee = bare(node.expression);
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
      if (name === "mutate" && !handsOn(node))
        found.push({
          call: (node.arguments[0]?.getText() ?? "").replace(/\s+/g, " ").slice(0, 60),
          decided: node.arguments.slice(1).some(says),
        });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const sources = () =>
  (readdirSync(src, { recursive: true }) as string[])
    .filter((path) => /\.tsx?$/.test(path) && !/\.(test|bench)\.tsx?$/.test(path))
    .sort();

describe("every project change says whether it is a step of undo", () => {
  it("reads the forms a call can take", () => {
    const read = (code: string) => scan("x.tsx", code).map((c) => c.decided);
    for (const decided of [
      "mutate(f, undefined, { undo: true })",
      "ctx.mutate(f, { label, undo: false })",
      "props.mutate?.(f, edit, a ? { undo: true } : { undo: false })",
      "live.mutate!(f, { undo: true })",
    ])
      expect(read(decided), decided).toEqual([true]);
    for (const open of [
      "mutate(f)",
      "binding.mutate(f, undefined, { label })",
      "mutate(f, undefined, { undo: changed })",
      "mutate(f, undefined, { undo })",
      "mutate(f, undefined, { undo: true, ...rest })",
      "mutate(f, undefined, a ? { undo: true } : undefined)",
      "const opts = { undo: true }; mutate(f, undefined, opts)",
      "const g = (edit) => mutate((p) => p, edit)",
    ])
      expect(read(open), open).toEqual([false]);
    expect(read("const a = (change, opts) => mutate(change, undefined, opts); const b = (change, opts) => ctx.mutate(change, opts);")).toEqual([]);
  });

  it("has a line in one list for each undecided call, and no line without its call", () => {
    let calls = 0;
    const open: string[] = [];
    for (const path of sources())
      for (const { call, decided } of scan(path, readFileSync(src + path, "utf8"))) {
        calls++;
        if (!decided) open.push(`src/${path}: ${call}`);
      }
    // A scan that finds nothing would pass for ever once the lists are gone.
    expect(calls).toBeGreaterThan(20);
    const stale: string[] = [];
    for (const name of listFiles().filter((n) => n.endsWith(".json")))
      for (const line of JSON.parse(readFileSync(lists + name, "utf8")) as { file: string; call: string }[]) {
        const at = open.indexOf(`${line.file}: ${line.call}`);
        if (at < 0) stale.push(`${name}: ${line.file}: ${line.call}`);
        else open.splice(at, 1);
      }
    expect({ undecidedCallsWithNoLine: open, linesWithNoUndecidedCall: stale })
      .toEqual({ undecidedCallsWithNoLine: [], linesWithNoUndecidedCall: [] });
  });

  // From the end of wave 2 (CONTRACTS K12.3): UNDO_COVERAGE_FINAL=1.
  it.runIf(process.env.UNDO_COVERAGE_FINAL === "1")("leaves no project change undecided", () => {
    expect(listFiles()).toEqual([]);
  });
});
