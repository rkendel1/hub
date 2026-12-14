/**
 * One application, one permission model, no module reaching another's data through a shared name. Every function a
 * module declares is guarded by that module's own permission (or one of FeltKit's built-in ones, or "public" /
 * "authenticated"), and a role granted for one module does not open another.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createTestApp } from "@feltdb/feltkit/testing";
import { api } from "../feltkit/_generated/api.js";

const BUILTIN = new Set(["apikeys", "authority", "configuration", "credential", "feltkit", "files", "intelligence", "jobs", "notifications", "schedules", "secrets", "tenant", "webhooks", "integrations"]);
const MODULES = readdirSync(new URL("../modules/", import.meta.url));

test("every module's functions, channels and integrations are guarded by that module's own permissions", () => {
  const strays: string[] = [];
  for (const m of MODULES) {
    for (const f of readdirSync(new URL(`../modules/${m}/server/`, import.meta.url)).filter((n) => n.endsWith(".ts"))) {
      const text = readFileSync(new URL(`../modules/${m}/server/${f}`, import.meta.url), "utf8");
      for (const [, p] of text.matchAll(/\b(?:access|send|receive):\s*"([a-zA-Z0-9_.*-]+)"/g)) {
        if (p === "public" || p === "authenticated" || !p.includes(".") || p.startsWith(`${m}.`) || BUILTIN.has(p.split(".")[0]!)) continue;
        strays.push(`${m}/server/${f}: ${p}`);
      }
      for (const [, p] of text.matchAll(/\bauth\.(?:has|require)(?:\?\.)?\(\s*"([a-zA-Z0-9_.*-]+)"/g)) {
        if (p.startsWith(`${m}.`) || BUILTIN.has(p.split(".")[0]!)) continue;
        strays.push(`${m}/server/${f}: checks ${p}`);
      }
    }
  }
  assert.deepEqual(strays, []);
});

test("a role for one module does not open another: the read-only guest of My Work can't reach meetings or workspaces", async () => {
  const t = await createTestApp();
  try {
    await t.as("guest").query(api.mywork_tasks.list, {});
    const forbidden = (e: unknown) => (e as { code?: string }).code === "FORBIDDEN";
    await assert.rejects(t.as("guest").query(api.meetings_meetings.list, {}), forbidden);
    await assert.rejects(t.as("guest").query(api.canvas_workspaces.mine, {}), forbidden);
    await assert.rejects(t.as("guest").mutation(api.mywork_tasks.create, { title: "x" }), forbidden);
    // A member reaches all three, each as themself.
    await t.as("lin").query(api.mywork_tasks.list, {});
    await t.as("lin").query(api.meetings_meetings.list, {});
    await t.as("lin").query(api.canvas_workspaces.mine, {});
  } finally {
    await t.close();
  }
});

test("Meetings' administration is its own: an organization member who is not an admin can't change meeting settings", async () => {
  const t = await createTestApp();
  try {
    const forbidden = (e: unknown) => (e as { code?: string }).code === "FORBIDDEN";
    const current = await t.as("ada").query(api.meetings_settings.get, {});
    await assert.rejects(t.as("lin").mutation(api.meetings_settings.save, current as never), forbidden);
  } finally {
    await t.close();
  }
});
