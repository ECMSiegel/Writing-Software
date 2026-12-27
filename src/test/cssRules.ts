/** Reading the sources as text, for the unit tests that guard the stylesheets (plain Node, no DOM). */
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();

/** Every file under `dir` with this ending, as sorted paths from the repo root. */
export function filesUnder(ending: string, dir = join(ROOT, "src")): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...filesUnder(ending, full));
    else if (name.endsWith(ending)) out.push(relative(ROOT, full).split("\\").join("/"));
  }
  return out.sort();
}

export type Rule = { selector: string; atRules: string[]; body: string };

// Every block that holds declarations, with the at-rules (@media, @supports, ...) around it.
export function parseRules(text: string): Rule[] {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, (m) => " ".repeat(m.length));
  const rules: Rule[] = [];
  const stack: string[] = [];
  let start = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === "{") {
      stack.push(clean.slice(start, i).trim().split(";").pop()!.trim());
      start = i + 1;
    } else if (ch === "}") {
      const prelude = stack.pop() ?? "";
      const body = clean.slice(start, i);
      if (!prelude.startsWith("@") && body.includes(":")) {
        rules.push({ selector: prelude, atRules: stack.filter((s) => s.startsWith("@")), body });
      }
      start = i + 1;
    }
  }
  return rules;
}

/** The declarations of a rule's body; property names in lower case. */
export function declarations(body: string): { prop: string; value: string }[] {
  return body
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.includes(":") && !part.includes("{"))
    .map((part) => {
      const colon = part.indexOf(":");
      return { prop: part.slice(0, colon).trim().toLowerCase(), value: part.slice(colon + 1).trim() };
    });
}
