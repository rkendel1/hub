/**
 * Asking the organization's EVE from a conversation. A message addressed to her (_eve.ts) is sent to EVE's API
 * (integration `eveapi`); a job, run as the person, looks for the run's result and puts her answer in the conversation.
 */
import { s } from "@feltdb/feltkit";
import type { MutationCtx } from "@feltdb/feltkit";
import { api } from "../../../feltkit/_generated/api.js";
import { app, conversations, messages } from "./app.js";
import { appendMessage } from "./assistant.js";
import { FOLLOW_FOR_MS, nextDelay } from "./_eve.js";
import * as ops from "./_ops.js";

type Run = { id?: string; status?: string; reply?: string; error?: unknown };

const enqueue = (ctx: MutationCtx, payload: { conversationId: string; runId: string; since: number }, delayMs: number) =>
  ctx.afterCommit.jobs.enqueue("eve.follow", payload, { runAt: new Date(Date.now() + delayMs).toISOString(), maxAttempts: 8 });

/** Say something in the conversation about one run of EVE's, once per (run, what). */
async function say(ctx: MutationCtx, conversationId: string, runId: string, what: string, text: string): Promise<string> {
  const intent = `eve.${what}`;
  const prior = (await ctx.db.find(messages, { conversationId })).find((m) => m.interpretation?.agentTaskId === runId && m.interpretation?.intent === intent);
  if (prior) return prior.id;
  return appendMessage(ctx, conversationId, { role: "assistant", text, interpretation: { intent, source: "rules", agentTaskId: runId } });
}

/** Records that EVE was asked (or could not be) and starts looking for her answer. */
export const asked = app.mutation({
  access: "mywork.agentwork.write",
  visibility: "internal",
  args: { conversationId: s.string(), key: s.string(), runId: s.optional(s.string()), problem: s.optional(s.string({ maxLength: 500 })) },
  returns: s.string(),
  retry: { sequenceConflicts: 3 },
  handler: async (ctx, { conversationId, key, runId, problem }) => {
    await ops.own(ctx, conversations, conversationId, "conversation");
    if (!runId) return say(ctx, conversationId, key, "unreachable", `I couldn't reach Eve (${problem ?? "no answer"}). Try again in a moment.`);
    const id = await say(ctx, conversationId, runId, "asked", "Asked Eve. Her answer will show up here.");
    enqueue(ctx, { conversationId, runId, since: Date.now() }, 1_500);
    return id;
  },
});

/** One look at the run came back: post what there is to say, or look again later. */
export const observed = app.mutation({
  access: "mywork.agentwork.write",
  visibility: "internal",
  args: { conversationId: s.string(), runId: s.string(), since: s.number(), status: s.string(), reply: s.optional(s.string()) },
  returns: s.null(),
  retry: { sequenceConflicts: 3 },
  handler: async (ctx, { conversationId, runId, since, status, reply }) => {
    await ops.own(ctx, conversations, conversationId, "conversation");
    if (status === "completed") {
      await say(ctx, conversationId, runId, "answered", `**Eve:** ${reply?.trim() || "(She finished without saying anything.)"}`);
      return null;
    }
    if (!["queued", "running", "waiting", "unknown"].includes(status)) {
      await say(ctx, conversationId, runId, "failed", `Eve couldn't finish that (${status}).${reply?.trim() ? `\n\n**Eve:** ${reply.trim()}` : ""}`);
      return null;
    }
    if (status === "waiting") await say(ctx, conversationId, runId, "waiting", "Eve is waiting on an approval before she goes on. Open Eve to decide.");
    const elapsed = Date.now() - since;
    if (elapsed > FOLLOW_FOR_MS) {
      await say(ctx, conversationId, runId, "slow", "Eve hasn't finished after 30 minutes, so I've stopped checking. You can see where she is in Eve.");
      return null;
    }
    enqueue(ctx, { conversationId, runId, since }, nextDelay(elapsed));
    return null;
  },
});

export const follow = app.action({
  access: "mywork.agentwork.write",
  args: { conversationId: s.string(), runId: s.string({ maxLength: 200 }), since: s.number() },
  returns: s.null(),
  handler: async (ctx, args) => {
    let run: Run = {};
    try {
      run = (await ctx.integrations.invoke("eveapi.run", { id: args.runId })) as Run;
    } catch {
      // Unreachable or refused this time: looked at again, until FOLLOW_FOR_MS.
    }
    await ctx.runMutation(api.mywork_eve.observed, { ...args, status: run.status ?? "unknown", ...(run.reply ? { reply: run.reply.slice(0, 7500) } : {}) });
    return null;
  },
});
