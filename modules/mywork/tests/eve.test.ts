/** Asking the organization's EVE from a conversation: what counts as addressed to her. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { eveRequest, nextDelay } from "../server/_eve.js";

test("messages addressed to Eve go to her, with the address removed", () => {
  assert.equal(eveRequest("ask Eve to summarize this week"), "summarize this week");
  assert.equal(eveRequest("Ask eve what she knows about pricing"), "what she knows about pricing");
  assert.equal(eveRequest("@eve draft a launch note"), "draft a launch note");
  assert.equal(eveRequest("Eve, are you there?"), "are you there?");
  assert.equal(eveRequest("hey eve: look into the renewal"), "look into the renewal");
});

test("messages that only mention her, or say nothing to her, stay with Anywhere Aide", () => {
  for (const text of ["what did Eve do yesterday?", "remind me to email Eve", "evening plans", "Everyone, hello", "@eve", "ask Eve", "add a task to ask Eve about pricing"]) assert.equal(eveRequest(text), null, text);
});

test("she is looked at often at first, then less", () => {
  assert.deepEqual([nextDelay(0), nextDelay(60_000), nextDelay(600_000)], [2_000, 10_000, 30_000]);
});
