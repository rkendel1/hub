/**
 * xeet in an AppBoundry artifact (package.json "imports" #xeet, condition "appboundry"): not available.
 *
 * Recording an observation verifies the uploaded capture with xeet's WebAssembly against the stored bytes, in the
 * process that records it. An artifact has no filesystem to load xeet from and cannot instantiate a module of its own,
 * and an action in an artifact cannot read stored files. So observations are refused here, before anything is
 * uploaded, with the same UNAVAILABLE a FeltKit server gives when xeet is not in its build. Nothing unverified is ever
 * recorded. On a FeltKit server, _xeet.ts stands here.
 */
import { fail } from "@feltdb/feltkit";

const UNAVAILABLE = "Observations are unavailable on AppBoundry: verifying a capture needs xeet's WebAssembly, which an artifact cannot run.";

export function requireObservations(): void {
  fail("UNAVAILABLE", UNAVAILABLE);
}

export function xeetDir(): string {
  return fail("UNAVAILABLE", UNAVAILABLE);
}

export async function xeetModule(): Promise<{ verify_screenshot(document: string, image: Uint8Array, context: string | undefined): string; understand_artifact(document: string, request: string): string }> {
  return fail("UNAVAILABLE", UNAVAILABLE);
}

export function sha256Of(_bytes: Uint8Array): string {
  return fail("UNAVAILABLE", UNAVAILABLE);
}
