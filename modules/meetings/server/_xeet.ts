/**
 * xeet's WebAssembly on a FeltKit server (package.json "imports" #xeet, default): read from the build's files and
 * instantiated in this process, with node:crypto for the digest of an uploaded capture. In an AppBoundry artifact,
 * _xeet_artifact.ts stands here.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fail } from "@feltdb/feltkit";

/** Observations can be captured here (xeet runs in this process); where they cannot, this refuses before anything starts. */
export function requireObservations(): void {}

/** SHA-256 of the bytes, as lowercase hex. */
export const sha256Of = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/**
 * Where xeet's WebAssembly is: public/xeet in a checkout (development, tests), dist/client/xeet in a built image (the
 * build copies public/ into the client bundle and the production image has no public/).
 */
export function xeetDir(root = process.cwd()): string {
  const candidates = [join(root, "public", "xeet"), join(root, "dist", "client", "xeet")];
  const found = candidates.find((dir) => existsSync(join(dir, "xeet_wasm.js")) && existsSync(join(dir, "xeet_wasm_bg.wasm")));
  if (!found) fail("UNAVAILABLE", "Observations are unavailable: xeet's WebAssembly is not in this build.");
  return found;
}

let xeet: { verify_screenshot(document: string, image: Uint8Array, context: string | undefined): string; understand_artifact(document: string, request: string): string } | null = null;
export async function xeetModule() {
  if (!xeet) {
    const dir = xeetDir();
    const glue = await import(/* @vite-ignore */ join(dir, "xeet_wasm.js"));
    glue.initSync({ module: readFileSync(join(dir, "xeet_wasm_bg.wasm")) });
    xeet = glue;
  }
  return xeet!;
}
