/**
 * The workspace addresses Hub's one sidebar links to (modules/multiplayer/src/navigation.ts): what each opens, and the
 * address of each place. Anything else opens nothing, so a mistyped or crafted hash cannot open a screen by accident.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { workspaceHref, workspaceLocation } from "../modules/multiplayer/src/navigation";

test("each workspace place has one address, and that address opens it", () => {
  const places = [
    { kind: "members" }, { kind: "activity" }, { kind: "inbox" }, { kind: "settings" }, { kind: "account" },
    { kind: "new-channel" }, { kind: "new-message" }, { kind: "invite" }, { kind: "canvas" },
    { kind: "search", q: "launch plan" },
  ] as const;
  for (const where of places) {
    const href = workspaceHref(where);
    assert.ok(href.startsWith("/workspaces#/"), href);
    assert.deepEqual(workspaceLocation(href.slice("/workspaces".length)), where, href);
  }
});

test("a conversation address is the published one, and opens that conversation", () => {
  const href = workspaceHref({ kind: "conversation", channelId: "ch_123" });
  const where = workspaceLocation(href.slice("/workspaces".length));
  assert.equal(where?.kind, "conversation");
  assert.equal(where?.kind === "conversation" && where.channelId, "ch_123");
});

test("anything else opens nothing: unknown screens, old names, empty or malformed searches", () => {
  for (const hash of ["", "#", "#/", "#/board", "#/deployments", "#/members/extra", "#members", "#/search/", "#/search/%E0%A4%A", `#/search/${"x".repeat(201)}`, "#/MEMBERS"]) {
    assert.equal(workspaceLocation(hash), null, hash);
  }
});
