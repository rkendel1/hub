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
import { grants as canvasGrants, workspaces as canvasWorkspaces } from "../modules/canvas/server/app.ts";
import { WORKSPACE_BOARD_GRANTOR, insertDoc, record as canvasRecord, workspaceGrantee } from "../modules/canvas/server/_access.ts";
import { create as createCanvasWorkspace } from "../modules/canvas/server/workspaces.ts";
import { create as createMeeting } from "../modules/meetings/server/meetings.ts";
import { channelMembers, participants } from "../modules/multiplayer/server/app.ts";
import { loadChannel } from "../modules/multiplayer/server/_authz.ts";
import { currentSeats, insertMessage } from "../modules/multiplayer/server/_ops.ts";
import { localRole } from "../modules/multiplayer/server/_roles.ts";

/** Provenance between records of different modules: source -> result, for one person. */
export const links = app.collection(
  "workflows_links",
  {
    kind: s.enum(["actionitem.task", "workspace.board", "conversation.meeting"] as const),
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

// ---- Workspaces (Multiplayer) with Canvas and Meetings ------------------------------------------------------------

/** The session's workspace, for a person: a guest or an agent of the workspace is refused. */
function workspacePerson(ctx: MutationCtx): { id: string; name: string; role: string } {
  const tenant = ctx.auth.tenant;
  if (!tenant) fail("FAILED_PRECONDITION", "Open a workspace first.");
  const role = localRole(tenant.role);
  if (role === "guest" || role === "agent" || ctx.auth.requirePrincipal().type !== "user") fail("FORBIDDEN", "The workspace's people do this; its guests and agents don't.");
  return { id: tenant.id, name: tenant.name, role };
}

/**
 * The workspace's board: one Canvas workspace per Workspaces workspace, made the first time one of its people opens
 * it, by that person (who owns it in Canvas). Its members reach it through one grant that FeltKit's live membership
 * decides (modules/canvas/server/_access.ts workspaceMemberGrants): no per-person copies to fall out of date.
 * Everyone who opens it after that gets the same board.
 */
export const workspaceBoard = app.mutation({
  access: "multiplayer.workspaces.read",
  args: {},
  returns: s.object({ ref: s.string(), created: s.boolean() }),
  retry: { sequenceConflicts: 3 },
  handler: async (ctx: MutationCtx) => {
    const workspace = workspacePerson(ctx);
    // One board per workspace even when two people open it at once: the second run sees the first one's link.
    await ctx.db.sequence(`workflows.board:${workspace.id}`);
    const [existing] = (await ctx.db.find(links, { kind: "workspace.board", sourceId: workspace.id }, { limit: 1 })) as Array<{ targetId: string }>;
    if (existing) {
      const [board] = (await ctx.db.find(canvasWorkspaces, { rid: existing.targetId }, { limit: 1 })) as Array<{ rid: string; slug?: string }>;
      if (board) return { ref: board.slug ?? board.rid, created: false };
    }
    if (!ctx.auth.has("canvas.workspaces.create")) fail("FORBIDDEN", "You can't make boards here.");
    const board = (await createCanvasWorkspace.handler(ctx, { name: `${workspace.name} board`.slice(0, 120), description: `The shared board of the ${workspace.name} workspace.` })) as { rid: string; slug: string | null };
    const now = Date.now();
    const grant = await insertDoc(ctx, canvasGrants, {
      workspaceRid: board.rid, principalId: workspaceGrantee(workspace.id), principalType: "workspace", displayName: `Members of ${workspace.name}`.slice(0, 200),
      role: "editor" as const, grantedBy: WORKSPACE_BOARD_GRANTOR, createdAt: now, via: "direct" as const,
    });
    await canvasRecord(ctx as never, board.rid, "grant.created", { kind: "workspace", rid: board.rid }, undefined, grant);
    await ctx.db.insert(links, {
      kind: "workspace.board", owner: workspace.id, sourceModule: "multiplayer", sourceCollection: "tenants", sourceId: workspace.id,
      targetModule: "canvas", targetCollection: "canvas_workspaces", targetId: board.rid, createdAt: now,
    });
    return { ref: board.slug ?? board.rid, created: true };
  },
});

/**
 * A meeting from a conversation: a Meetings meeting that the conversation's people are invited to (as they are now),
 * announced in the conversation with its link. You must be in the conversation, and allowed to create meetings. While
 * that meeting is open, asking again returns it instead of starting a second one.
 */
export const meetingFromConversation = app.mutation({
  access: "multiplayer.messages.write",
  args: { channelId: s.string({ maxLength: 128 }) },
  returns: s.object({ code: s.string(), meetingId: s.string(), created: s.boolean() }),
  retry: { sequenceConflicts: 3 },
  handler: async (ctx: MutationCtx, { channelId }) => {
    workspacePerson(ctx);
    if (!ctx.auth.has("meetings.meetings.create")) fail("FORBIDDEN", "You can't start meetings here.");
    // Multiplayer's own rule for posting: the conversation must be in this workspace and you in it (_authz.ts).
    const { channel, participant, member } = await loadChannel(ctx as never, channelId);
    if (channel.workspaceId !== ctx.auth.tenant!.id || !member) fail("NOT_FOUND", "No such conversation, or you're not in it.");
    await ctx.db.sequence(`workflows.meeting:${channel.id}`);
    for (const l of (await ctx.db.find(links, { kind: "conversation.meeting", sourceId: channel.id }, { limit: 50 })) as Array<{ targetId: string }>) {
      const open = (await ctx.db.get(meetings, l.targetId)) as (Meeting & { closedAt?: number }) | null;
      if (open && open.closedAt === undefined) return { code: open.code, meetingId: open.id, created: false };
    }
    // The conversation's people as they are now: current seats, people only (agents are not invited), not you.
    const invited: string[] = [];
    for (const seat of await currentSeats(ctx as never, (await ctx.db.find(channelMembers, { channelId: channel.id })) as never[])) {
      const p = (await ctx.db.get(participants, (seat as { participantId: string }).participantId)) as { principalId: string; kind: string; persona?: boolean } | null;
      if (p && p.kind === "human" && !p.persona && p.principalId !== participant.principalId) invited.push(p.principalId);
    }
    const title = channel.kind === "public" || channel.kind === "private" ? `#${channel.name}` : `${participant.displayName}'s conversation`;
    const meeting = (await createMeeting.handler(ctx, { title: title.slice(0, 120), access: "invited", invited: invited.slice(0, 100) })) as { id: string; code: string };
    await insertMessage(ctx as never, channel, participant.id, { text: `Started a meeting: **${title}** — join at /m/${meeting.code}` });
    await ctx.db.insert(links, {
      kind: "conversation.meeting", owner: participant.principalId, sourceModule: "multiplayer", sourceCollection: "multiplayer_channels", sourceId: channel.id,
      sourceContext: { meetingId: meeting.id, meetingTitle: title.slice(0, 120) },
      targetModule: "meetings", targetCollection: "meetings_meetings", targetId: meeting.id, createdAt: Date.now(),
    });
    return { code: meeting.code, meetingId: meeting.id, created: true };
  },
});
