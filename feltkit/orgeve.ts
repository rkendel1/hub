/**
 * The organization's EVE across Hub (feltkit/_orgeve.ts holds the record and the placement rule).
 *
 *   get, save      administrators: the grant Org EVE issued to Hub's connection, and where she may be used
 *   availability   anyone signed in: whether she is available in Ask, Meetings and the session's workspace
 *   request/follow a workspace conversation: `@eve <what>` is asked of Org EVE through Hub's connection
 *                  (AppPort eve.work.request), and her answer is posted in the thread of the message that asked
 *                  (eve.work.read). Jobs, run as the person who asked, inside their workspace.
 *
 * Hub asks for the organization, not on a person's behalf: Org EVE runs the work as the connection (or the profile
 * its administrator chose for it), under her own policy and approvals. Who asked, and where, travels as context in
 * the message and the reference, never as authority.
 */
import { fail, s } from "@feltdb/feltkit";
import { app } from "./app.ts";
import { KEY, orgEve, orgEveHistory, orgEveSettings, placed } from "./_orgeve.ts";
import { agentRequests, channels, messages, participants } from "../modules/multiplayer/server/app.ts";
import { EVE_PRINCIPAL, insertMessage, joinChannel } from "../modules/multiplayer/server/_ops.ts";
import { EVE_HANDLE } from "../modules/multiplayer/server/_foundry.ts";
import { FOLLOW_FOR_MS, nextDelay } from "../modules/mywork/server/_eve.ts";

// ── Hub's connection to Org EVE ─────────────────────────────────────────────────────────────────────────────────
// Meetings' `eve` integration (modules/meetings/server/app.ts) is Hub's one connection to her application: one
// destination, one credential (`credential-ref:eve`). Its request and read operations carry eve.work.request
// and eve.work.read; only this file's jobs call them.

function appport(capability: string, grantRef: string, input: Record<string, unknown>, idempotencyKey?: string) {
  return { protocol: "appport/1", type: "request", requestId: `hub_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, capability: { name: capability, version: 1 }, invocation: { grantRef }, input, ...(idempotencyKey ? { idempotencyKey } : {}) };
}

// ── Administrators ──────────────────────────────────────────────────────────────────────────────────────────────

const Placement = {
  ask: s.boolean(),
  meetings: s.boolean(),
  workspaces: s.enum(["all", "none", "selected"] as const),
  workspaceIds: s.array(s.string({ maxLength: 200 }), { maxItems: 1000 }),
};
const Settings = s.object({
  saved: s.boolean(),
  grantRef: s.optional(s.string()),
  ...Placement,
  updatedAt: s.optional(s.number()),
  updatedByName: s.optional(s.string()),
});

export const get = app.query({
  access: "orgeve.settings.read",
  returns: Settings,
  handler: async (ctx) => {
    const row = await orgEve(ctx);
    if (!row) return { saved: false, ask: true, meetings: true, workspaces: "all" as const, workspaceIds: [] };
    return { saved: true, ...(row.grantRef ? { grantRef: row.grantRef } : {}), ask: row.ask, meetings: row.meetings, workspaces: row.workspaces, workspaceIds: row.workspaceIds, updatedAt: row.updatedAt, updatedByName: row.updatedByName };
  },
});

/** Record the grant and where she may be used. Saving without a grant disconnects her from every workspace. */
export const save = app.mutation({
  access: "orgeve.settings.write",
  args: { grantRef: s.optional(s.string({ maxLength: 200 })), ...Placement },
  returns: s.object({ ok: s.boolean() }),
  handler: async (ctx, args) => {
    const me = ctx.auth.requirePrincipal();
    const grantRef = args.grantRef?.trim();
    if (grantRef && !/^[A-Za-z0-9_.:-]{1,200}$/.test(grantRef)) fail("INVALID_ARGUMENT", "A grant reference is the id Org EVE shows for Hub's connection (letters, digits, '_', '-', '.', ':').");
    const workspaceIds = [...new Set(args.workspaceIds.map((w) => w.trim()).filter(Boolean))];
    if (args.workspaces === "selected" && !workspaceIds.length) fail("INVALID_ARGUMENT", "Choose at least one workspace, or choose all or none.");
    const record = {
      key: KEY, ...(grantRef ? { grantRef } : {}), ask: args.ask, meetings: args.meetings, workspaces: args.workspaces,
      workspaceIds: args.workspaces === "selected" ? workspaceIds : [], updatedAt: Date.now(), updatedById: me.id, updatedByName: (me as any).displayName ?? me.id,
    };
    const row = await orgEve(ctx);
    const id = row ? (await ctx.db.replace(orgEveSettings, row.id, record), row.id) : await ctx.db.insert(orgEveSettings, record);
    const { updatedAt: _a, updatedById: _b, updatedByName: _c, ...previous } = (row ?? {}) as any;
    await orgEveHistory.record(ctx, { subject: "settings", id, type: "orgeve.settings.saved", data: { by: { id: me.id, name: record.updatedByName }, previous: row ? { ...previous, id: undefined } : null, now: { grantRef: grantRef ?? null, ask: record.ask, meetings: record.meetings, workspaces: record.workspaces, workspaceIds: record.workspaceIds } } });
    // Her profile in conversations (@eve): one for the application, like the room agent's.
    if (grantRef && record.workspaces !== "none") await ensureEve(ctx);
    return { ok: true };
  },
});

/** The changes, newest first (administrators). */
export const history = app.query({
  access: "orgeve.settings.read",
  returns: s.array(s.object({ at: s.number(), by: s.string(), summary: s.string() })),
  handler: async (ctx) => {
    const rows = (await ctx.db.find(orgEveHistory, {})) as any[];
    return rows.sort((a, b) => b.at - a.at).slice(0, 50).map((r) => {
      const n = r.data?.now ?? {};
      const where = [n.ask ? "Ask" : null, n.meetings ? "Meetings" : null, n.workspaces === "all" ? "every workspace" : n.workspaces === "selected" ? `${n.workspaceIds?.length ?? 0} workspace(s)` : null].filter(Boolean).join(", ") || "nowhere";
      return { at: r.at, by: r.data?.by?.name ?? "", summary: `${n.grantRef ? "Connected" : "Not connected"}; available in ${where}` };
    });
  },
});

/** Where she is available to the caller now (no grant, no ids beyond the session's own workspace). */
export const availability = app.query({
  access: "orgeve.use",
  returns: s.object({ connected: s.boolean(), ask: s.boolean(), meetings: s.boolean(), workspace: s.boolean(), decided: s.boolean() }),
  handler: async (ctx) => {
    const row = await orgEve(ctx);
    return { connected: Boolean(row?.grantRef), ask: row ? row.ask : true, meetings: row ? row.meetings : true, workspace: placed(row, "workspaces", ctx.auth.tenant?.id ?? null), decided: Boolean(row) };
  },
});

async function ensureEve(ctx: any): Promise<string> {
  const [existing] = await ctx.db.find(participants, { principalId: EVE_PRINCIPAL });
  if (existing) return existing.id;
  const [byHandle] = await ctx.db.find(participants, { handle: EVE_HANDLE });
  if (byHandle) { await ctx.db.patch(participants, byHandle.id, { principalId: EVE_PRINCIPAL }); return byHandle.id; }
  return ctx.db.insert(participants, {
    principalId: EVE_PRINCIPAL, kind: "agent", agentType: "application", handle: EVE_HANDLE, displayName: "EVE",
    title: "The organization's EVE", createdAt: Date.now(),
  });
}

// ── Workspaces ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * A person asked her in a conversation (messages:send saw `@eve` and this workspace has her): the request, recorded
 * with the message in the same transaction, and the job that asks Org EVE after it commits.
 */
export async function askFromMessage(ctx: any, channel: { id: string; workspaceId: string; name?: string; kind?: string }, message: { id: string; text: string }, asker: { id: string; displayName: string }, eveId: string): Promise<string | null> {
  const text = message.text.replace(new RegExp(`(^|\\s)@(${EVE_HANDLE}|assistant)\\b[,:]?`, "gi"), " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  await joinChannel(ctx, channel.workspaceId, channel.id, eveId);
  const requestId = await ctx.db.insert(agentRequests, { workspaceId: channel.workspaceId, channelId: channel.id, messageId: message.id, agentId: eveId, requestedBy: asker.id, prompt: text.slice(0, 8000), status: "pending", createdAt: Date.now() });
  ctx.afterCommit.jobs.enqueue("orgeve.request", { requestId }, { maxAttempts: 3 });
  return requestId;
}

type Pending = { requestId: string; grantRef: string; message: string; reference: string; session?: string; run?: string; since: number; waitingSaid?: boolean };

/** The request, for the person who made it, while this workspace still has her. */
async function mine(ctx: any, requestId: string) {
  const req: any = await ctx.db.get(agentRequests, requestId);
  const me = ctx.auth.requirePrincipal();
  const asker: any = req ? await ctx.db.get(participants, req.requestedBy) : null;
  if (!req || !asker || asker.principalId !== me.id) fail("NOT_FOUND", "No such request.");
  const eve: any = await ctx.db.get(participants, req.agentId);
  if (!eve || eve.principalId !== EVE_PRINCIPAL) fail("NOT_FOUND", "No such request.");
  return { req, asker };
}

export const pending = app.query({
  access: "orgeve.use",
  visibility: "internal",
  args: { requestId: s.string() },
  returns: s.union([s.null(), s.object({ requestId: s.string(), grantRef: s.string(), message: s.string(), reference: s.string(), session: s.optional(s.string()), run: s.optional(s.string()), since: s.number(), waitingSaid: s.optional(s.boolean()), closed: s.optional(s.string()) })]),
  handler: async (ctx, { requestId }) => {
    const { req, asker } = await mine(ctx, requestId);
    if (req.status !== "pending") return null;
    const row = await orgEve(ctx);
    const channel: any = await ctx.db.get(channels, req.channelId);
    const base = { requestId, grantRef: row?.grantRef ?? "", message: "", reference: `hub:workspace/${req.workspaceId}/conversation/${req.channelId}/message/${req.messageId}`, since: req.createdAt, ...(req.phase === "waiting" ? { waitingSaid: true } : {}), ...(req.interactionKey ? { session: req.interactionKey.split("#")[0], run: req.interactionKey.split("#")[1] } : {}) };
    if (!placed(row, "workspaces", req.workspaceId)) return { ...base, closed: "An administrator has not made EVE available in this workspace." };
    const where = channel ? (channel.kind === "public" || channel.kind === "private" ? `#${channel.name}` : "a direct conversation") : "a conversation";
    return { ...base, message: `${asker.displayName} asked in ${where} of a Hub workspace:\n\n${req.prompt}` };
  },
});

/** Post her words in the thread of the message that asked, once per (request, what), and settle the request. */
export const settle = app.mutation({
  access: "orgeve.use",
  visibility: "internal",
  args: { requestId: s.string(), status: s.enum(["asked", "pending", "done", "failed"] as const), text: s.optional(s.string({ maxLength: 8000 })), session: s.optional(s.string()), run: s.optional(s.string()), error: s.optional(s.string({ maxLength: 500 })), followInMs: s.optional(s.integer({ minimum: 0, maximum: 600_000 })) },
  returns: s.null(),
  retry: { sequenceConflicts: 3 },
  handler: async (ctx, a) => {
    const { req } = await mine(ctx, a.requestId);
    if (req.status !== "pending") return null;
    if (a.status === "asked" && a.session && a.run) await ctx.db.patch(agentRequests, req.id, { interactionKey: `${a.session}#${a.run}` });
    if (a.text) {
      const channel: any = await ctx.db.get(channels, req.channelId);
      const asked: any = await ctx.db.get(messages, req.messageId);
      if (channel && asked) {
        const root = asked.rootId ? await ctx.db.get(messages, asked.rootId) : asked;
        const { id } = await insertMessage(ctx, channel, req.agentId, { text: a.text, root, mentions: [req.requestedBy] });
        if (a.status === "done" || a.status === "failed") await ctx.db.patch(agentRequests, req.id, { replyId: id });
        else if (a.status === "pending") await ctx.db.patch(agentRequests, req.id, { phase: "waiting" });
      }
    }
    if (a.status === "done" || a.status === "failed") await ctx.db.patch(agentRequests, req.id, { status: a.status, finishedAt: Date.now(), ...(a.error ? { error: a.error } : {}) });
    else if (a.followInMs !== undefined) ctx.afterCommit.jobs.enqueue("orgeve.follow", { requestId: req.id }, { runAt: new Date(Date.now() + a.followInMs).toISOString(), maxAttempts: 8 });
    return null;
  },
});

const reason = (e: any) => `${e?.code ?? "ERROR"}: ${String(e?.message ?? e).slice(0, 300)}`;

/** Job: ask Org EVE through Hub's connection. */
export const request = app.action({
  access: "orgeve.use",
  args: { requestId: s.string() },
  returns: s.null(),
  handler: async (ctx, { requestId }) => {
    const p: Pending & { closed?: string } | null = (await ctx.runQuery({ name: "orgeve:pending" } as never, { requestId } as never)) as any;
    if (!p) return null;
    if (p.closed) { await settleAs(ctx, requestId, "failed", p.closed, p.closed); return null; }
    let out: any;
    try {
      out = await ctx.integrations.invoke("eve.request", appport("eve.work.request", p.grantRef, { message: p.message, reference: p.reference, idempotencyKey: `hub:${requestId}` }, `hub:${requestId}`));
    } catch (e) {
      const why = reason(e);
      await settleAs(ctx, requestId, "failed", `I couldn't reach the organization's EVE (${why}).`, why);
      return null;
    }
    if (!out?.ok) {
      const why = `${out?.error?.code ?? "REFUSED"}: ${out?.error?.message ?? "Org EVE refused."}`.slice(0, 500);
      await settleAs(ctx, requestId, "failed", `The organization's EVE did not take this (${why}).`, why);
      return null;
    }
    const session = out.output?.session?.id ?? out.output?.session;
    const run = out.output?.run;
    if (typeof session !== "string" || typeof run !== "string") { await settleAs(ctx, requestId, "failed", "The organization's EVE answered without a session.", "no session in the answer"); return null; }
    await ctx.runMutation({ name: "orgeve:settle" } as never, { requestId, status: "asked", session, run, followInMs: 1_500 } as never);
    return null;
  },
});

/** Job: look at the run once; post her answer, or look again later. */
export const follow = app.action({
  access: "orgeve.use",
  args: { requestId: s.string() },
  returns: s.null(),
  handler: async (ctx, { requestId }) => {
    const p: Pending & { closed?: string } | null = (await ctx.runQuery({ name: "orgeve:pending" } as never, { requestId } as never)) as any;
    if (!p || !p.session || !p.run) return null;
    if (p.closed) { await settleAs(ctx, requestId, "failed", p.closed, p.closed); return null; }
    let run: any = null;
    try {
      const out: any = await ctx.integrations.invoke("eve.read", appport("eve.work.read", p.grantRef, { session: p.session, run: p.run }));
      if (out?.ok) run = out.output?.run ?? null;
    } catch {
      // Unreachable this time: looked at again, until FOLLOW_FOR_MS.
    }
    const status = run?.status ?? "unknown";
    const reply = typeof run?.reply === "string" ? run.reply.trim().slice(0, 7500) : "";
    if (status === "completed") { await settleAs(ctx, requestId, "done", reply || "(EVE finished without saying anything.)"); return null; }
    if (!["queued", "running", "waiting", "unknown"].includes(status)) {
      await settleAs(ctx, requestId, "failed", `EVE couldn't finish that (${status}).${reply ? `\n\n${reply}` : ""}`, String(status));
      return null;
    }
    const elapsed = Date.now() - p.since;
    if (elapsed > FOLLOW_FOR_MS) { await settleAs(ctx, requestId, "failed", "EVE hasn't finished after 30 minutes, so Hub stopped checking. You can see where she is in Org EVE.", "not finished in 30 minutes"); return null; }
    await ctx.runMutation({ name: "orgeve:settle" } as never, { requestId, status: "pending", ...(status === "waiting" && !p.waitingSaid ? { text: "EVE is waiting on an approval in Org EVE before she goes on." } : {}), followInMs: nextDelay(elapsed) } as never);
    return null;
  },
});

const settleAs = (ctx: any, requestId: string, status: "done" | "failed", text: string, error?: string) =>
  ctx.runMutation({ name: "orgeve:settle" } as never, { requestId, status, text, ...(error ? { error } : {}) } as never);
