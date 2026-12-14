/**
 * Cross-module work inside the one application: a meeting's action item becomes a task in the assignee's own list.
 * It needs both modules' permissions, applies Meetings' own read rules, records where the task came from, and is
 * idempotent per person. Anyone who may not read the item gets the same answer as for an item that does not exist.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestApp } from "@feltdb/feltkit/testing";
import { api } from "../feltkit/_generated/api.js";

const code = (e: unknown) => (e as { code?: string }).code;

async function meetingWithItem(t: Awaited<ReturnType<typeof createTestApp>>) {
  const m = await t.as("ada").mutation(api.meetings_meetings.create, { title: "Budget review" });
  await t.as("ada").mutation(api.meetings_calls.join, { code: m.code });
  await t.as("grace").mutation(api.meetings_calls.join, { code: m.code });
  const item = await t.as("ada").mutation(api.meetings_actions.add, { code: m.code, text: "Send the budget", assignee: "grace", dueAt: Date.UTC(2026, 11, 18, 12) });
  return { m, item };
}

test("an action item assigned to you becomes your task once, with its source recorded", async () => {
  const t = await createTestApp();
  try {
    const { item } = await meetingWithItem(t);
    const first = await t.as("grace").mutation(api.workflows.actionItemToTask, { actionItemId: item.id });
    assert.equal(first.created, true);
    const again = await t.as("grace").mutation(api.workflows.actionItemToTask, { actionItemId: item.id });
    assert.deepEqual(again, { taskId: first.taskId, created: false }, "doing it again returns the same task");

    const tasks = (await t.as("grace").query(api.mywork_tasks.list, {})) as Array<{ id: string; title: string; due?: string; notes?: string }>;
    const task = tasks.find((x) => x.id === first.taskId)!;
    assert.equal(task.title, "Send the budget");
    assert.equal(task.due, "2026-12-18");
    assert.match(task.notes ?? "", /Budget review/);
    assert.deepEqual(await t.as("grace").query(api.workflows.sourcesOfMyTasks, {}), [{ taskId: first.taskId, source: { module: "meetings", id: item.id, meetingTitle: "Budget review" } }]);
    assert.deepEqual(await t.as("grace").query(api.workflows.myLinkedActionItems, {}), [item.id]);

    // The task is Grace's alone; the action item in Meetings is unchanged.
    assert.equal(((await t.as("ada").query(api.mywork_tasks.list, {})) as unknown[]).length, 0);
    const items = (await t.as("grace").query(api.meetings_actions.list, { mine: true })) as Array<{ id: string; status: string }>;
    assert.equal(items.find((i) => i.id === item.id)?.status, "open");
    // My Work's own action log records the creation, with evidence read back from the store.
    const log = (await t.as("grace").query(api.mywork_actions.list, {})) as Array<{ kind: string; status: string; evidence?: { collection: string; id: string; verified: boolean } }>;
    assert.ok(log.some((a) => a.kind === "task.create" && a.status === "succeeded" && a.evidence?.collection === "tasks" && a.evidence.id === first.taskId && a.evidence.verified));
  } finally {
    await t.close();
  }
});

test("someone who may not read the action item gets NOT_FOUND, the same as for no item; without the permissions, FORBIDDEN", async () => {
  const t = await createTestApp();
  try {
    const { item } = await meetingWithItem(t);
    // Alan is a member of the organization but took no part in the meeting.
    await assert.rejects(t.as("alan").mutation(api.workflows.actionItemToTask, { actionItemId: item.id }), (e) => code(e) === "NOT_FOUND");
    await assert.rejects(t.as("alan").mutation(api.workflows.actionItemToTask, { actionItemId: "no-such-item" }), (e) => code(e) === "NOT_FOUND");
    // The read-only guest holds neither Meetings' nor My Work's write permission.
    await assert.rejects(t.as("guest").mutation(api.workflows.actionItemToTask, { actionItemId: item.id }), (e) => code(e) === "FORBIDDEN");
    assert.deepEqual(await t.as("alan").query(api.workflows.sourcesOfMyTasks, {}), []);
  } finally {
    await t.close();
  }
});
