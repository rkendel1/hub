#!/usr/bin/env node
/**
 * Import one Boundry product's domain code into Hub as a module, mechanically and reproducibly.
 *
 *   node scripts/port-module.mjs <module> <source checkout> <source commit>
 *
 * What it does (and nothing else):
 *   - copies the product's backend (feltkit/*.ts) to modules/<module>/server/, and the files it imports from
 *     shared/ and src/, its UI (src/) and its tests (tests/*.test.ts), keeping their relative layout;
 *   - renames the product's functions: module "tasks" becomes "<module>_tasks" (function names "tasks:list" and
 *     generated-API references api.tasks.* follow);
 *   - renames the product's collections to "<module>_<name>", so modules never share a collection by accident;
 *   - prefixes the product's own permissions with "<module>." where they are declared (`access`, `send`, `receive`)
 *     and where code checks them by name (`ctx.auth.has("...")`, `session.permissions.includes("...")`);
 *     FeltKit's built-in permissions, "public" and "authenticated" are left alone, so one module's role grants
 *     never open another module's functions;
 *   - writes feltkit/<module>_<file>.ts, a one-line entry per backend module (FeltKit loads feltkit/ only);
 *   - records the source, the commit and every file in modules/<module>/SOURCE.json.
 *
 * It does not touch the product's app.ts configuration beyond those renames: roles, services, components, agents and
 * integrations are merged into feltkit/app.ts by hand, deliberately, and reviewed there.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const [moduleName, sourceArg, commit] = process.argv.slice(2);
if (!moduleName || !sourceArg || !commit || !/^[a-z][a-z0-9]*$/.test(moduleName)) {
  console.error("usage: port-module.mjs <module> <source checkout> <source commit>");
  process.exit(2);
}
const hub = resolve(dirname(new URL(import.meta.url).pathname), "..");
const source = resolve(sourceArg);
const target = join(hub, "modules", moduleName);

/** FeltKit's own permission roots: shared by the whole application, never renamed. */
const BUILTIN = new Set(["apikeys", "authority", "configuration", "credential", "feltkit", "files", "intelligence", "jobs", "notifications", "schedules", "secrets", "tenant", "webhooks", "integrations"]);

const backend = readdirSync(join(source, "feltkit")).filter((f) => /\.(ts|mts|js|mjs)$/.test(f) && !f.endsWith(".d.ts"));
const modules = backend.filter((f) => !f.startsWith("_") && !/\.(test|spec)\./.test(f)).map((f) => f.replace(/\.[^.]+$/, ""));
const fnModules = modules.filter((m) => m !== "app");

const files = [];
const walk = (dir) => (existsSync(dir) ? readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (n === "node_modules" || n === "_generated" || n.startsWith(".")) return [];
  return statSync(p).isDirectory() ? walk(p) : [p];
}) : []);

const copy = (from, to) => { mkdirSync(dirname(to), { recursive: true }); cpSync(from, to); files.push(relative(target, to)); };

if (existsSync(target)) rmSync(target, { recursive: true });
for (const f of backend) copy(join(source, "feltkit", f), join(target, "server", f));
for (const sub of ["shared", "src", "components", "extension/src"]) for (const p of walk(join(source, sub))) copy(p, join(target, sub, relative(join(source, sub), p)));
for (const p of walk(join(source, "tests"))) if (/\.test\.[mc]?[jt]sx?$/.test(p) || p.includes(`${sep}fixtures${sep}`) || /tests[\\/]_[^\\/]+\.ts$/.test(p)) copy(p, join(target, "tests", relative(join(source, "tests"), p)));
for (const extra of ["demo.json"]) if (existsSync(join(source, extra))) copy(join(source, extra), join(target, extra));

// Permissions used by the product's functions.
const permissions = new Set();
for (const f of backend) for (const m of readFileSync(join(source, "feltkit", f), "utf8").matchAll(/\b(?:access|send|receive):\s*"([a-zA-Z0-9_.*-]+)"/g)) permissions.add(m[1]);
/** Permission checks by name, in the backend and the UI: `auth.has("x")`, `auth.has?.("x")`, `permissions?.includes("x")`. */
const CHECK = /(\bauth\.(?:has|require)(?:\?\.)?\(\s*|\bpermissions(?:\?\.|\.)includes\(\s*)"([a-zA-Z0-9_.*-]+)"/g;
const own = (p) => p.includes(".") && !BUILTIN.has(p.split(".")[0]);

const generated = join(hub, "feltkit", "_generated", "api.js");
const alt = fnModules.join("|");
let renamedCollections = [];
for (const rel of files) {
  const path = join(target, rel);
  if (!/\.(ts|tsx|mts|js|mjs)$/.test(path)) continue;
  let text = readFileSync(path, "utf8");
  const server = rel.startsWith(`server${sep}`);
  // Imports of the generated API and of the backend from outside it.
  text = text.replace(/(["'])((?:\.\.\/)+)feltkit\/_generated\/api(\.js)?\1/g, (_m, q) => {
    let r = relative(dirname(path), generated).split(sep).join("/");
    if (!r.startsWith(".")) r = `./${r}`;
    return `${q}${r}${q}`;
  });
  if (server) text = text.replace(/(["'])\.\/_generated\/api(\.js)?\1/g, (_m, q) => `${q}${relative(dirname(path), generated).split(sep).join("/")}${q}`);
  text = text.replace(/(["'])((?:\.\.\/)+)feltkit\/(?!_generated)/g, (_m, q, ups) => `${q}${ups}server/`);
  if (alt) {
    // Function names: "tasks:list" -> "mywork_tasks:list" (quoted, also inside template literals' fixed text).
    text = text.replace(new RegExp(`(["'\`])(${alt}):(?=[A-Za-z_$"'\`])`, "g"), (_m, q, mod) => `${q}${moduleName}_${mod}:`);
    // Generated API: api.tasks.list -> api.mywork_tasks.list
    text = text.replace(new RegExp(`\\bapi\\.(${alt})\\b`, "g"), (_m, mod) => `api.${moduleName}_${mod}`);
  }
  if (server && rel === `server${sep}app.ts`) text = adaptApp(text);
  if (server) {
    text = text.replace(/\b(app\.(?:collection|presence|auditTrail)\(\s*)"([A-Za-z0-9_.-]+)"/g, (_m, head, name) => { renamedCollections.push(name); return `${head}"${moduleName}_${name}"`; });
    text = text.replace(/\b(s\.ref\(\s*)"([A-Za-z0-9_.-]+)"/g, (_m, head, name) => `${head}"${moduleName}_${name}"`);
    text = text.replace(/(\b(?:access|send|receive):\s*)"([a-zA-Z0-9_.*-]+)"/g, (m, head, p) => (permissions.has(p) && own(p) ? `${head}"${moduleName}.${p}"` : m));
  }
  if (!rel.startsWith(`tests${sep}`)) text = text.replace(CHECK, (m, head, p) => (own(p) ? (permissions.add(p), `${head}"${moduleName}.${p}"`) : m));
  writeFileSync(path, text);
}

/**
 * The product's own application definition becomes Hub's: `export const app = feltkit({...})` is replaced by Hub's
 * single app, and the product's single sign-on is dropped (Hub has one). The configuration that was there is merged
 * into feltkit/app.ts by hand; the source commit in SOURCE.json keeps the original.
 */
function adaptApp(text) {
  const start = text.indexOf("export const app = feltkit(");
  if (start < 0) throw new Error("server/app.ts: no `export const app = feltkit(`");
  const end = text.indexOf("\n});", start);
  const hubApp = relative(join(target, "server"), join(hub, "feltkit", "app.ts")).split(sep).join("/");
  text = `${text.slice(0, start)}// This product now runs inside Boundry Hub: its roles, services and components are declared once, in
// feltkit/app.ts. This file keeps the module's collections.
import { app } from "${hubApp}";
export { app };${text.slice(end + 4)}`;
  text = text.replace(/import \{ singleSignOn \} from "\.\/_sso\.js";\n/, "");
  text = text.replace(/\n(\/\*\*[^\n]*single sign-on[^\n]*\*\/\n)?const sso = singleSignOn\(\);\n/, "\n");
  text = text.replace(/import \{ feltkit, /, "import { ").replace(/import \{ feltkit \} from "@feltdb\/feltkit";\n/, "");
  return text;
}

// Entries FeltKit loads.
const entries = [];
for (const m of fnModules) {
  const entry = join(hub, "feltkit", `${moduleName}_${m}.ts`);
  writeFileSync(entry, `// Generated by scripts/port-module.mjs: the ${moduleName} module's "${m}" functions.\nexport * from "../modules/${moduleName}/server/${m}.ts";\n`);
  entries.push(relative(hub, entry));
}

writeFileSync(join(target, "SOURCE.json"), `${JSON.stringify({
  module: moduleName,
  source: { repository: process.env.PORT_REPOSITORY ?? null, commit },
  functions: Object.fromEntries(fnModules.map((m) => [m, `${moduleName}_${m}`])),
  collections: Object.fromEntries([...new Set(renamedCollections)].sort().map((c) => [c, `${moduleName}_${c}`])),
  permissions: Object.fromEntries([...permissions].filter(own).sort().map((p) => [p, `${moduleName}.${p}`])),
  entries,
  files: files.sort(),
}, null, 2)}\n`);
console.log(`${moduleName}: ${files.length} files, ${fnModules.length} function modules, ${new Set(renamedCollections).size} collections, ${[...permissions].filter(own).length} permissions renamed`);
