/**
 * Workspaces (Multiplayer) with Canvas and Meetings inside the one application:
 *  - each workspace has one board (a Canvas workspace); its people reach it while their session works in that
 *    workspace, through FeltKit's live membership, and lose it the moment they are removed;
 *  - a meeting started from a conversation invites that conversation's people, is announced there, and is reused while
 *    it is open. Someone outside the conversation cannot start one from it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestApp } from "@feltdb/feltkit/testing";
import { api } from "../feltkit/_generated/api.js";

const code = (e: unknown) => (e as { code?: string }).code;
const ADA = { id: "ada", type: "user" as const, displayName: "Ada Lovelace", roles: ["member", "admin"] };
const GRACE = { id: "grace", type: "user" as const, displayName: "Grace Hopper", roles: ["member"] };
const ALAN = { id: "alan", type: "user" as const, displayName: "Alan Turing", roles: ["member"] };
const LIN = { id: "lin", type: "user" as const, displayName: "Lin Chen", roles: ["member"] };

type T = Awaited<ReturnType<typeof createTestApp>>;
const actor = async (t: T, ws: string, who: { id: string }) => ({ ...(await t.tenancy!.context(ws, who.id))!, principalId: who.id });

/** Acme: Ada owns it, Grace and Alan are members, Lin is a guest. Everyone has entered it. */
async function acme(t: T) {
  const ws = (await t.tenancy!.create("Acme", ADA)).id;
  const ada = t.as(ADA, { tenant: ws });
  await ada.mutation(api.multiplayer_me.ensure, {});
  const join = async (who: typeof GRACE, role: string) => {
    const { token } = await t.tenancy!.invite(await actor(t, ws, ADA), { email: `${who.id}@example.com`, role });
    await t.tenancy!.accept(token, who, { allowAnyAddress: true });
    const caller = t.as(who, { tenant: ws });
    await caller.mutation(api.multiplayer_me.ensure, {});
    return caller;
  };
  return { ws, ada, grace: await join(GRACE, "workspace-member"), alan: await join(ALAN, "workspace-member"), lin: await join(LIN, "workspace-guest") };
}

test("a workspace has one board; its people reach it through their live membership", async () => {
  const t = await createTestApp();
  try {
    const { ws, ada, grace, lin } = await acme(t);
    const first = await grace.mutation(api.workflows.workspaceBoard, {});
    assert.equal(first.created, true);
    assert.deepEqual(await ada.mutation(api.workflows.workspaceBoard, {}), { ref: first.ref, created: false }, "the same board for everyone");

    // Grace made it, so Canvas has her as its owner; Ada reaches it as a member of Acme, and can change it.
    const board = await ada.query(api.canvas_workspaces.get, { ref: first.ref });
    assert.equal(board.name, "Acme board");
    assert.equal(board.access.level, "write");
    assert.ok((await ada.query(api.canvas_workspaces.mine, {})).some((w: { rid: string }) => w.rid === board.rid), "listed among Ada's boards");
    await ada.mutation(api.canvas_canvases.create, { ref: board.rid, name: "Planning" });

    // A guest of the workspace gets neither the workflow nor the board.
    await assert.rejects(lin.mutation(api.workflows.workspaceBoard, {}), (e) => code(e) === "FORBIDDEN");
    await assert.rejects(lin.query(api.canvas_workspaces.get, { ref: board.rid }), (e) => code(e) === "FORBIDDEN");
    // Outside the workspace (a session working in no workspace, or someone who never joined): no board.
    await assert.rejects(t.as(ADA).query(api.canvas_workspaces.get, { ref: board.rid }), (e) => code(e) === "FORBIDDEN");
    await assert.rejects(t.as({ id: "mallory", type: "user", roles: ["member"] }).mutation(api.workflows.workspaceBoard, {}), (e) => code(e) === "FORBIDDEN");

    // Removed from the workspace: the board is gone on the next call, with nothing to clean up.
    await t.tenancy!.remove(await actor(t, ws, ADA), ALAN.id);
    await assert.rejects(t.as(ALAN, { tenant: ws }).query(api.canvas_workspaces.get, { ref: board.rid }), (e) => ["FORBIDDEN", "UNAUTHORIZED"].includes(code(e)!));
  } finally {
    await t.close();
  }
});

test("a board grant names its issuer: a Canvas share to a workspace's members does not open the board to them", async () => {
  const t = await createTestApp();
  try {
    const { ws, grace } = await acme(t);
    // Someone's own Canvas workspace, shared by its owner with the principal id the workflow's grant uses.
    const own = await t.as(LIN).mutation(api.canvas_workspaces.create, { name: "Lin's private board" });
    await t.as(LIN).mutation(api.canvas_sharing.grant, { ref: own.rid, principalId: `tenant:${ws}`, role: "editor" });
    await assert.rejects(grace.query(api.canvas_workspaces.get, { ref: own.rid }), (e) => code(e) === "FORBIDDEN");
  } finally {
    await t.close();
  }
});

test("a meeting from a conversation invites its people, is announced there, and is reused while open", async () => {
  const t = await createTestApp();
  try {
    const { ada, grace, alan } = await acme(t);
    const graceId = (await grace.query(api.multiplayer_me.get, {}))!.participant.id;
    const room = await ada.mutation(api.multiplayer_channels.create, { name: "launch", kind: "private" });
    await ada.mutation(api.multiplayer_channels.addMembers, { channelId: room, participantIds: [graceId] });

    const started = await grace.mutation(api.workflows.meetingFromConversation, { channelId: room });
    assert.equal(started.created, true);
    const messages = (await ada.query(api.multiplayer_messages.list, { channelId: room })) as { items?: Array<{ text: string }> } | Array<{ text: string }>;
    const texts = (Array.isArray(messages) ? messages : messages.items ?? []).map((m) => m.text);
    assert.ok(texts.some((x) => x.includes(`/m/${started.code}`)), "announced in the conversation with its link");
    // Ada is invited (she is in the conversation); Alan, a member of the workspace who is not, is not.
    await t.as(ADA).mutation(api.meetings_calls.join, { code: started.code });
    await assert.rejects(t.as(ALAN).mutation(api.meetings_calls.join, { code: started.code }));
    assert.deepEqual(await ada.mutation(api.workflows.meetingFromConversation, { channelId: room }), { code: started.code, meetingId: started.meetingId, created: false }, "the open meeting, not a second one");

    // Someone outside the conversation cannot start one from it.
    await assert.rejects(alan.mutation(api.workflows.meetingFromConversation, { channelId: room }), (e) => code(e) === "NOT_FOUND");

    // Once it has ended, the next one is new.
    await t.as(GRACE).mutation(api.meetings_meetings.endMeeting, { code: started.code });
    const next = await ada.mutation(api.workflows.meetingFromConversation, { channelId: room });
    assert.equal(next.created, true);
    assert.notEqual(next.code, started.code);
  } finally {
    await t.close();
  }
});
