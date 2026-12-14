import { test } from "node:test";
import assert from "node:assert/strict";
import { configuredProducts, parseOrigin, PRODUCTS } from "../shared/products.ts";
import { classifyNoResponse, classifyResponse } from "../shared/outcome.ts";

test("product origins are exact origins; HTTPS in production; anything else is reported, never used", () => {
  assert.deepEqual(parseOrigin("https://canvas.example.test", true), { state: "configured", origin: "https://canvas.example.test" });
  assert.deepEqual(parseOrigin("https://canvas.example.test/", true), { state: "configured", origin: "https://canvas.example.test" });
  assert.deepEqual(parseOrigin(undefined, true), { state: "not-configured" });
  assert.deepEqual(parseOrigin("  ", true), { state: "not-configured" });
  for (const bad of ["http://canvas.example.test", "https://canvas.example.test/app", "https://u:p@canvas.example.test", "ftp://x.test", "canvas", "https://canvas.example.test?x"]) {
    assert.equal(parseOrigin(bad, true).state, "invalid", bad);
  }
  assert.equal(parseOrigin("http://canvas.localhost:4101", false).state, "configured");
});

test("every product is listed; a separate-identity product is never treated as one Hub can act in", () => {
  const products = configuredProducts({ HUB_ORIGIN_CANVAS: "https://canvas.example.test", HUB_ORIGIN_MEETINGS: "http://insecure.example.test" }, true);
  assert.equal(products.length, PRODUCTS.length);
  assert.equal(products.find((p) => p.id === "canvas")!.origin, "https://canvas.example.test");
  const meetings = products.find((p) => p.id === "meetings")!;
  assert.equal(meetings.origin, null);
  assert.match(meetings.problem!, /HTTPS in production/);
  assert.equal(products.find((p) => p.id === "appboundry")!.access, "separate");
});

test("only the product's own success marker is success", () => {
  assert.deepEqual(classifyResponse(200, { ok: true, value: 1, requestId: "r1" }, null, "change"), { ok: true, value: 1, requestId: "r1" });
  const noMarker = classifyResponse(200, { value: 1 }, null, "change");
  assert.equal(noMarker.ok, false);
  assert.equal(!noMarker.ok && noMarker.state, "unknown", "a change without confirmation is unknown, not done");
  assert.equal((classifyResponse(200, null, null, "read") as any).state, "failed");
});

test("a change with no answer, or a server failure, is unknown, never failed or done; a read is unreachable or unavailable", () => {
  assert.equal((classifyNoResponse("change") as any).state, "unknown");
  assert.equal((classifyNoResponse("read") as any).state, "unreachable");
  assert.equal((classifyResponse(500, { error: { code: "INTERNAL" } }, null, "change") as any).state, "unknown");
  assert.equal((classifyResponse(503, null, null, "read") as any).state, "unavailable");
});

test("refusals keep the product's meaning: signed out, forbidden (and whether for CSRF), not found, conflict, invalid, rate limited", () => {
  assert.equal((classifyResponse(401, { error: { code: "UNAUTHORIZED", message: "Sign in" } }, null, "read") as any).state, "signed-out");
  const csrf = classifyResponse(403, { error: { code: "FORBIDDEN", hint: "CSRF" } }, null, "change") as any;
  assert.equal(csrf.state, "forbidden");
  assert.equal(csrf.csrf, true);
  assert.equal((classifyResponse(403, { error: { code: "FORBIDDEN" } }, null, "change") as any).csrf, false);
  assert.equal((classifyResponse(404, {}, null, "read") as any).state, "not-found");
  assert.equal((classifyResponse(409, { error: { code: "CONFLICT", message: "Stale revision" } }, null, "change") as any).message, "Stale revision");
  assert.equal((classifyResponse(400, { error: { code: "INVALID_ARGUMENT" } }, null, "change") as any).state, "invalid");
  const limited = classifyResponse(429, {}, "12", "read") as any;
  assert.equal(limited.state, "rate-limited");
  assert.equal(limited.retryAfterSeconds, 12);
  assert.equal((classifyResponse(429, {}, "soon", "read") as any).retryAfterSeconds, null);
});

test("a product's message is kept as text and bounded", () => {
  const long = "x".repeat(2000);
  assert.equal((classifyResponse(403, { error: { message: long } }, null, "read") as any).message.length, 500);
});
