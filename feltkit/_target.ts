/**
 * What this process is building Hub for. On a FeltKit server (dev, start, test, every other deploy target) it is
 * "server". `feltkit build --target appboundry` and `feltkit deploy` to AppBoundry build without built-in accounts,
 * which an AppBoundry host does not serve (FK-GAP-013).
 *
 * Read from the command line, and for `feltkit deploy` without --target from the target FeltKit remembered, because
 * FeltKit writes the artifact's manifest from the app as loaded in this Node process: the `appboundry` import
 * condition alone (#target) changes the artifact's program but not its manifest. vite.config.ts asks the same
 * question for the frontend.
 */
export type Target = "server" | "appboundry" | "appboundry-self-hosted";

export function targetOf(argv: readonly string[], remembered: () => unknown): Target {
  const args = argv.slice(2);
  const command = args[0];
  if (command !== "build" && command !== "deploy") return "server";
  const at = args.findIndex((a) => a === "--target" || a.startsWith("--target="));
  const named = at < 0 ? (command === "deploy" ? remembered() : null) : args[at]!.includes("=") ? args[at]!.slice("--target=".length) : args[at + 1];
  return named === "appboundry" || named === "appboundry-self-hosted" ? named : "server";
}

function rememberedTarget(): unknown {
  try {
    const fs = process.getBuiltinModule("node:fs");
    return (JSON.parse(fs.readFileSync(".feltkit/deploy-target.json", "utf8")) as { target?: unknown }).target;
  } catch {
    return null;
  }
}

export const target: Target = targetOf(process.argv, rememberedTarget);
/** An AppBoundry artifact, managed or self-hosted. */
export const artifact = target !== "server";
