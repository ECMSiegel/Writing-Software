// Strings that would do something if they were ever treated as Typst markup or code. The data module must
// carry each one as plain text, in exactly one run (PLAN-TY D2). Copied unchanged, in file order, from the 22
// "CASE: " paragraphs of docs/agent-work/2026-12-09-0.6.0/research/trial-sources/typst/docs/hostile.json
// (each is the run that follows the "CASE: " run).
export const hostileStrings: string[] = [
  "#read(\"/etc/passwd\")",
  "#import \"@preview/cetz:0.3.0\": *",
  "$x^2$",
  "*not bold*",
  "_not italic_",
  "back\\slash \\ and \\n",
  "`backticks`",
  "```raw```",
  "<label>",
  "@ref",
  "= not a heading",
  "- not a list",
  "+ not enum",
  "// not a comment",
  "/* not a comment */",
  "#{ panic(\"boom\") }",
  "#eval(\"1+1\")",
  "#image(\"/etc/hosts\")",
  "\\#escaped",
  "[brackets] ~ tilde -- dash --- em",
  "#set page(fill: red)",
  "\"quotes\" 'single'",
];
