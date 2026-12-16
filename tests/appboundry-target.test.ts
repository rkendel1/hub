/**
 * Hub builds two ways (feltkit/_target.ts): for a FeltKit server, with built-in accounts, and for AppBoundry, without
 * them. These pin which commands get which.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { targetOf } from "../feltkit/_target.ts";
import { app } from "../feltkit/app.ts";
import { signInHref } from "../src/authboundry.tsx";

const of = (command: string, remembered: unknown = null) => targetOf(["node", "feltkit", ...command.split(" ")], () => remembered);

test("an AppBoundry build or deploy is recognized, by flag or by the remembered deploy target", () => {
  assert.equal(of("build --target appboundry"), "appboundry");
  assert.equal(of("build --target=appboundry"), "appboundry");
  assert.equal(of("deploy --target appboundry --yes"), "appboundry");
  assert.equal(of("deploy", "appboundry"), "appboundry");
  assert.equal(of("deploy --target appboundry-self-hosted"), "appboundry-self-hosted");
});

test("everything else is the FeltKit server, including after an AppBoundry deploy was remembered", () => {
  for (const command of ["dev", "start", "build", "test", "deploy --target fly", "deploy --target=container"]) {
    assert.equal(of(command, command.startsWith("deploy") ? "appboundry" : null), "server", command);
  }
  assert.equal(of("build", "appboundry"), "server");
  assert.equal(of("start", "appboundry"), "server");
  assert.equal(of("deploy"), "server");
});

test("the FeltKit server keeps its built-in accounts", () => {
  assert.deepEqual(app.options.auth?.accounts?.roles, ["member"]);
});

test("the sign-in link returns to the current path and query, and never carries the fragment", () => {
  const at = new URL("https://hub.example/invite?from=mail#secret-invitation-token");
  assert.equal(signInHref(at), "/_appboundry/auth/sign-in?return_to=%2Finvite%3Ffrom%3Dmail");
});
