/**
 * Work that crosses modules, done in one step inside Hub. A workflow never widens what anyone may do: it requires
 * the permission of every module it touches, and applies each module's own rules with that module's own code
 * (the same checks its functions make). What it joined is recorded in workflows_links, so the result keeps where it
 * came from, and the same source never produces a second result for the same person.
 */
import { fail, s } from "@feltdb/feltkit";
import type { MutationCtx } from "@feltdb/feltkit";
import { app } from "./app.ts";
import { meetings } from "../modules/meetings/server/app.ts";
import { actionItems, mayReadRecords } from "../modules/meetings/server/_records.ts";
import { kindOf, mayAttend, requireStanding, type Meeting } from "../modules/meetings/server/_meeting.ts";
import { createTask } from "../modules/mywork/server/_ops.ts";

/** Provenance between records of different modules: source -> result, for one person. */
export const links = app.collection(
  "workflows_links",
  {
    kind: s.enum(["actionitem.task"] as const),
    owner: s.string(),
    /** The source record: module, collection and id, plus what it was about when the link was made. */
    sourceModule: s.string(),
    sourceCollection: s.string(),
    sourceId: s.string(),
    sourceContext: s.optional(s.object({ meetingId: s.optional(s.string()), meetingTitle: s.optional(s.string()) })),
    /** The record the workflow made. */
    targetModule: s.string(),
    targetCollection: s.string(),
    targetId: s.string(),
    createdAt: s.number(),
  },
  { indexes: [{ fields: ["owner"] }, { fields: ["sourceId"] }] },
);

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * A meeting's action item becomes a task in your own list. You must be able to read the action item where Meetings
 * says so (an attendee who may read that call's records) and be allowed to keep tasks; the item is not changed.
 * Doing it again returns the same task.
 */
export const actionItemToTask = app.mutation({
  access: "meetings.actions.read",
  args: { actionItemId: s.string({ maxLength: 64 }) },
  returns: s.object({ taskId: s.string(), created: s.boolean() }),
  retry: { sequenceConflicts: 3 },
  handler: async (ctx: MutationCtx, { actionItemId }) => {
    if (!ctx.auth.has("mywork.tasks.write")) fail("FORBIDDEN", "You can't keep tasks here.");
    await requireStanding(ctx);
    const me = ctx.auth.requirePrincipal();
    const item = (await ctx.db.get(actionItems, actionItemId)) as { id: string; meetingId: string; callId?: string; text: string; dueAt?: number } | null;
    const meeting = item ? ((await ctx.db.get(meetings, item.meetingId)) as Meeting | null) : null;
    // The same answer for an item that does not exist and one you may not read.
    if (!item || !meeting || !mayAttend(meeting, me.id, kindOf(me as never)) || !(await mayReadRecords(ctx, meeting, item.callId, me.id))) {
      fail("NOT_FOUND", "No such action item, or you can't see it.");
    }
    const [existing] = (await ctx.db.find(links, { sourceId: item.id, owner: me.id, kind: "actionitem.task" }, { limit: 1 })) as Array<{ targetId: string }>;
    if (existing) return { taskId: existing.targetId, created: false };
    const { task } = await createTask(
      ctx,
      { title: item.text.slice(0, 200), notes: `From the meeting “${meeting.title}”.`, ...(item.dueAt ? { due: day(item.dueAt) as never } : {}) },
      { via: "ui" },
    );
    await ctx.db.insert(links, {
      kind: "actionitem.task",
      owner: me.id,
      sourceModule: "meetings",
      sourceCollection: "meetings_actionItems",
      sourceId: item.id,
      sourceContext: { meetingId: meeting.id, meetingTitle: meeting.title },
      targetModule: "mywork",
      targetCollection: "mywork_tasks",
      targetId: task.id,
      createdAt: Date.now(),
    });
    return { taskId: task.id, created: true };
  },
});

/** Where your tasks came from, when a workflow made them: task id -> its source. */
export const sourcesOfMyTasks = app.query({
  access: "mywork.tasks.read",
  args: {},
  returns: s.array(s.object({ taskId: s.string(), source: s.object({ module: s.string(), id: s.string(), meetingTitle: s.optional(s.string()) }) })),
  handler: async (ctx) => {
    const me = ctx.auth.requirePrincipal();
    const rows = (await ctx.db.find(links, { owner: me.id }, { limit: 500 })) as Array<{ targetId: string; sourceModule: string; sourceId: string; sourceContext?: { meetingTitle?: string } }>;
    return rows.map((r) => ({ taskId: r.targetId, source: { module: r.sourceModule, id: r.sourceId, ...(r.sourceContext?.meetingTitle ? { meetingTitle: r.sourceContext.meetingTitle } : {}) } }));
  },
});

/** Action items you already turned into tasks (ids), so Today can say so. */
export const myLinkedActionItems = app.query({
  access: "meetings.actions.read",
  args: {},
  returns: s.array(s.string()),
  handler: async (ctx) => {
    const me = ctx.auth.requirePrincipal();
    const rows = (await ctx.db.find(links, { owner: me.id, kind: "actionitem.task" }, { limit: 500 })) as Array<{ sourceId: string }>;
    return rows.map((r) => r.sourceId);
  },
});
