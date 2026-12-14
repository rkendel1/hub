/** Hub's one address space: every module's screens, the addresses people already share, and old in-app links. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { NAVIGATION, parseRoute } from "../src/routes";

test("each section has one address, and the navigation names only real sections", () => {
  assert.deepEqual(parseRoute("/"), { section: "today" });
  assert.deepEqual(parseRoute("/ask"), { section: "ask", conversation: null });
  assert.deepEqual(parseRoute("/ask/c%201"), { section: "ask", conversation: "c 1" });
  for (const s of ["tasks", "memory", "research", "projects", "files", "approvals", "settings"]) assert.deepEqual(parseRoute(`/${s}/`), { section: s });
  for (const n of NAVIGATION) assert.notEqual(parseRoute(n.href).section, "not-found", n.href);
  assert.deepEqual(parseRoute("/nowhere"), { section: "not-found" });
});

test("meeting addresses stay as people share them: /m/<code>, its recap, and /meetings/<id>", () => {
  assert.deepEqual(parseRoute("/meetings"), { section: "meetings", page: "list" });
  assert.deepEqual(parseRoute("/m/abc-defg-hij"), { section: "meetings", page: "call", code: "abc-defg-hij" });
  assert.deepEqual(parseRoute("/m/abc-defg-hij/recap"), { section: "meetings", page: "recap", code: "abc-defg-hij" });
  assert.deepEqual(parseRoute("/m/abc-defg-hij/recap/2"), { section: "meetings", page: "recap", code: "abc-defg-hij", call: 2 });
  assert.deepEqual(parseRoute("/meetings/mt_1"), { section: "meetings", page: "meeting", id: "mt_1" });
  assert.deepEqual(parseRoute("/m/not-a-code"), { section: "not-found" });
});

test("workspace addresses stay as people share them; the JSON forms are the server's, not a page", () => {
  assert.deepEqual(parseRoute("/canvas"), { section: "canvas", page: "list" });
  assert.deepEqual(parseRoute("/invite"), { section: "canvas", page: "invite" });
  const w = parseRoute("/w/team-plan/c/cv_1");
  assert.equal(w.section, "canvas");
  assert.equal((w as { page: string }).page, "workspace");
  assert.deepEqual(parseRoute("/w/team-plan.json"), { section: "not-found" });
});

test("My Work's old in-app links still land on the same screen", () => {
  assert.deepEqual(parseRoute("/", "#/chat/conv1"), { section: "ask", conversation: "conv1" });
  assert.deepEqual(parseRoute("/", "#/chat"), { section: "ask", conversation: null });
  assert.deepEqual(parseRoute("/", "#/activity"), { section: "approvals" });
  assert.deepEqual(parseRoute("/", "#/tasks"), { section: "tasks" });
  assert.deepEqual(parseRoute("/", "#/unknown"), { section: "today" });
});
