// The design-foundation gate for Hub (stack-ui 0.12 conformance, --independent mode: Hub is checked under its own
// id, "hub"). Renders every Hub page from a running Hub (HUB, default the local one), saves the markup, and runs the
// foundation's own checker over the markup, Hub's stylesheet and its source.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "test-results", "stack-ui");
const HUB = process.env.HUB ?? "http://hub.boundry.localhost:4100";
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const { chromium } = require("playwright");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  for (const path of ["/", "/ask", "/work", "/applications", "/connections", "/knowledge", "/governance", "/settings", "/nope"]) {
    await page.goto(`${HUB}${path}`);
    await page.waitForFunction(() => !document.querySelector('[data-gate-state="checking"]') && document.querySelector("main"));
    const name = path === "/" ? "home" : path.slice(1);
    writeFileSync(join(OUT, `${name}.html`), `<!doctype html>\n${await page.evaluate(() => document.documentElement.outerHTML)}`);
  }
} finally {
  await browser.close();
}
const tool = join(ROOT, "node_modules/@stack-ui/core/bin/conformance.mjs");
const run = spawnSync(process.execPath, [tool, "--independent", "hub", "--app", "--html", OUT, "--css", join(ROOT, "src/styles.css"), "--exceptions", join(ROOT, "stack-exceptions.json"), "--source", join(ROOT, "src"), join(ROOT, "index.html")], { stdio: "inherit" });
process.exit(run.status ?? 1);
