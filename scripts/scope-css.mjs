#!/usr/bin/env node
// Confines a module's stylesheet to the module's own subtree in Hub's page: `node scripts/scope-css.mjs <file> <class>`.
// Products styled the whole document (:root, body, bare element selectors); inside one application those rules
// would collide, so the file is wrapped in `@scope (.<class>)`. Document-level selectors become the scope root,
// the theme follows Hub's (stack-ui `data-stack-theme` on <html>), and @keyframes stay global. Idempotent.
import { readFileSync, writeFileSync } from "node:fs";

const [file, cls] = process.argv.slice(2);
if (!file || !/^[a-z][a-z0-9-]*$/.test(cls ?? "")) throw new Error("usage: scope-css.mjs <file> <class>");
const text = readFileSync(file, "utf8");
if (text.includes("@scope (")) process.exit(0);

const global = [];
const scoped = [];
for (let line of text.split("\n")) {
  if (/^@keyframes /.test(line)) { global.push(line); continue; }
  line = line.replace(/^:root\[data-theme="/, ':root[data-stack-theme="');
  line = line.replace(/^(:root\[[^\]]+\]) \{/, "$1 :scope {");
  line = line.replace(/^:root \{/, ":scope {");
  line = line.replace(/^html, body, #root \{/, ":scope {");
  line = line.replace(/^body \{/, ":scope {");
  scoped.push(line ? `  ${line}` : line);
}
writeFileSync(file, `${global.join("\n")}${global.length ? "\n" : ""}@scope (.${cls}) {\n${scoped.join("\n").replace(/\s+$/, "")}\n}\n`);
