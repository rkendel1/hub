/**
 * The organization's EVE across Hub (feltkit/orgeve.ts, feltkit/_orgeve.ts), on the real FeltKit runtime. Org EVE is a
 * contract stand-in here: an HTTP server answering AppPort requests at /appport (eve.work.request, eve.work.read,
 * eve.meetings.join) as Org EVE's AppPort contract answers them, checking Hub's connection token,
 * recording every envelope, and answering what a test scripts. Org EVE's own rules (the Hub connection kind, initiation,
 * consent, policy) are tested in its repository.
 */
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { createTestApp } from "@feltdb/feltkit/testing";
import { api } from "../feltkit/_generated/api.js";
import { setup } from "../modules/multiplayer/tests/helpers.js";

const TOKEN = "hub-connection-token-for-tests";
const GRANT = "grant_hub_test";

const stub = {
  calls: [] as Array<{ capability: string; grantRef: string; input: any; idempotencyKey?: string; auth?: string }>,
  /** What eve.work.read reports for the run. */
  run: { status: "running" } as { status: string; reply?: string },
  /** eve.work.request answers with a refusal instead. */
  refuse: null as null | { code: string; message: string },
  url: "",
  close: async () => undefined as void,
};

before(async () => {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const send = (status: number, v: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };
      if (req.url !== "/appport" || req.method !== "POST") return send(404, { ok: false });
      if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { ok: false, error: { code: "UNAUTHORIZED", message: "no connection" } });
      const e = JSON.parse(body);
      stub.calls.push({ capability: e.capability?.name, grantRef: e.invocation?.grantRef, input: e.input, idempotencyKey: e.idempotencyKey, auth: req.headers.authorization });
      if (e.invocation?.grantRef !== GRANT) return send(200, { ok: false, error: { code: "FORBIDDEN", message: "unknown grant" } });
      switch (e.capability?.name) {
        case "eve.work.request":
          if (stub.refuse) return send(200, { ok: false, error: stub.refuse });
          return send(200, { ok: true, output: { session: { object: "session", id: "ses_1", status: "queued" }, run: "run_1", created: true, initiation: { connection: "c1", onBehalfOf: null, profile: null, domain: "organization" } } });
        case "eve.work.read":
          return send(200, { ok: true, output: { session: { id: "ses_1" }, events: { data: [] }, run: { object: "run", id: "run_1", ...stub.run }, evidence: null } });
        case "eve.meetings.join":
          return send(200, { ok: true, output: { sessionId: "mtg_ses_1" } });
        case "eve.meetings.leave":
          return send(200, { ok: true, output: {} });
        default:
          return send(200, { ok: false, error: { code: "NOT_FOUND", message: e.capability?.name } });
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  stub.url = `http://127.0.0.1:${(server.address() as any).port}`;
  stub.close = () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); });
  process.env.EVE_APP_URL = stub.url;
  process.env.FELTKIT_CREDENTIAL_EVE = TOKEN;
});
after(() => stub.close());

function reset() { stub.calls = []; stub.run = { status: "running" }; stub.refuse = null; }

/** Run due jobs until `until` holds (jobs scheduled a little ahead included). */
async function settle(t: any, until: () => Promise<boolean>) {
  for (let i = 0; i < 80; i++) {
    await t.runtime.runServices();
    if (await until()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("jobs did not settle");
}

const code = (e: unknown) => (e as { code?: string }).code;
const ALL = { ask: true, meetings: true, workspaces: "all" as const, workspaceIds: [] as string[] };

test("only administrators read or change where EVE may be used; every change is kept with who made it", async () => {
  reset();
  const t = await createTestApp();
  try {
    await assert.rejects(t.as("lin").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL }), (e) => code(e) === "FORBIDDEN");
    await assert.rejects(t.as("lin").query(api.orgeve.get, {}), (e) => code(e) === "FORBIDDEN");
    assert.deepEqual(await t.as("lin").query(api.orgeve.availability, {}), { connected: false, ask: true, meetings: true, workspace: false, decided: false }, "nothing decided: Ask and Meetings keep their own configuration; no workspace has her");

    await t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL, ask: false });
    const saved = await t.as("ada").query(api.orgeve.get, {});
    assert.deepEqual([saved.saved, saved.grantRef, saved.ask, saved.meetings, saved.workspaces, saved.updatedByName], [true, GRANT, false, true, "all", "Ada Lovelace"]);
    const seen = await t.as("lin").query(api.orgeve.availability, {});
    assert.equal(seen.ask, false);
    assert.ok(!JSON.stringify(seen).includes(GRANT), "people see where she is available, never the grant");

    await assert.rejects(t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL, workspaces: "selected", workspaceIds: [] }), (e) => code(e) === "INVALID_ARGUMENT");
    await assert.rejects(t.as("ada").mutation(api.orgeve.save, { grantRef: "has spaces", ...ALL }), (e) => code(e) === "INVALID_ARGUMENT");
    await t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL });
    const history = await t.as("ada").query(api.orgeve.history, {});
    assert.equal(history.length, 2);
    assert.match(history[0]!.summary, /available in Ask, Meetings, every workspace/);
    assert.match(history[1]!.summary, /available in Meetings, every workspace/);
  } finally {
    await t.close();
  }
});

test("@eve in a workspace where she is available: asked through Hub's connection, her answer in the thread, as EVE", async () => {
  reset();
  const { t, ada, grace, ws, general } = await setup();
  try {
    // Not connected yet: @eve is nobody here, and nothing leaves Hub.
    await grace.mutation(api.multiplayer_messages.send, { channelId: general, text: "@eve what changed in the release?" });
    await t.runtime.runServices();
    assert.equal(stub.calls.length, 0);
    assert.ok(!(await grace.query(api.multiplayer_workspaces.get, {})).members.some((m: any) => m.handle === "eve"));

    await t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL });
    assert.equal((await grace.query(api.orgeve.availability, {})).workspace, true);
    assert.ok((await grace.query(api.multiplayer_workspaces.get, {})).members.some((m: any) => m.handle === "eve"), "she is in the workspace's directory, so she can be mentioned");

    const ask = await grace.mutation(api.multiplayer_messages.send, { channelId: general, text: "@eve summarize what changed in the release" });
    await settle(t, async () => stub.calls.some((c) => c.capability === "eve.work.request"));
    const req = stub.calls.find((c) => c.capability === "eve.work.request")!;
    assert.equal(req.auth, `Bearer ${TOKEN}`, "Hub's connection token, from FeltKit's credential");
    assert.equal(req.grantRef, GRANT);
    assert.equal(req.input.reference, `hub:workspace/${ws}/conversation/${general}/message/${ask.id}`);
    assert.match(req.input.message, /^Grace Hopper asked in #general of a Hub workspace:\n\nsummarize what changed in the release$/);
    assert.equal(req.input.onBehalfOf, undefined, "Hub asks for the organization; a display name is context, never authority");
    assert.equal(req.idempotencyKey, req.input.idempotencyKey);

    stub.run = { status: "completed", reply: "Three fixes and one new setting." };
    await settle(t, async () => (await grace.query(api.multiplayer_messages.thread, { rootId: ask.id })).replies.length > 0);
    const [reply] = (await grace.query(api.multiplayer_messages.thread, { rootId: ask.id })).replies;
    assert.equal(reply.author.handle, "eve");
    assert.equal(reply.text, "Three fixes and one new setting.");
    assert.ok(stub.calls.some((c) => c.capability === "eve.work.read" && c.input.session === "ses_1" && c.input.run === "run_1"));
    const [r] = await ada.query(api.multiplayer_agents.requests, { channelId: general });
    assert.deepEqual([r.status, r.replyId], ["done", reply.id]);
  } finally {
    await t.close();
  }
});

test("only the workspaces an administrator selected have her; closing a workspace stops work already asked", async () => {
  reset();
  const { t, grace, ws, general } = await setup();
  try {
    await t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL, workspaces: "selected", workspaceIds: ["some-other-workspace"] });
    assert.equal((await grace.query(api.orgeve.availability, {})).workspace, false);
    await grace.mutation(api.multiplayer_messages.send, { channelId: general, text: "@eve are you here?" });
    await t.runtime.runServices();
    assert.equal(stub.calls.length, 0, "not selected: @eve reaches nobody");

    await t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL, workspaces: "selected", workspaceIds: [ws] });
    const ask = await grace.mutation(api.multiplayer_messages.send, { channelId: general, text: "@eve draft the changelog" });
    await settle(t, async () => stub.calls.some((c) => c.capability === "eve.work.request"));
    // An administrator closes the workspace before she finishes: the next look ends it, and says why.
    await t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL, workspaces: "none" });
    stub.run = { status: "completed", reply: "should not be posted" };
    await settle(t, async () => (await grace.query(api.multiplayer_messages.thread, { rootId: ask.id })).replies.length > 0);
    const [reply] = (await grace.query(api.multiplayer_messages.thread, { rootId: ask.id })).replies;
    assert.match(reply.text, /has not made EVE available in this workspace/);
    assert.ok(!stub.calls.some((c) => c.capability === "eve.work.read"), "nothing more is read from Org EVE");
  } finally {
    await t.close();
  }
});

test("a refusal from Org EVE is said in the thread, not hidden", async () => {
  reset();
  const { t, grace, general } = await setup();
  try {
    await t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL });
    stub.refuse = { code: "FORBIDDEN", message: "An administrator has not enabled this connection to ask EVE for work." };
    const ask = await grace.mutation(api.multiplayer_messages.send, { channelId: general, text: "@eve plan the sprint" });
    await settle(t, async () => (await grace.query(api.multiplayer_messages.thread, { rootId: ask.id })).replies.length > 0);
    const [reply] = (await grace.query(api.multiplayer_messages.thread, { rootId: ask.id })).replies;
    assert.match(reply.text, /did not take this \(FORBIDDEN: An administrator has not enabled this connection/);
  } finally {
    await t.close();
  }
});

test("Meetings: Hub's grant serves an EVE agent registered without one; closing Meetings refuses adding her, leaving still works", async () => {
  reset();
  const t = await createTestApp();
  try {
    await t.as("ada").mutation(api.meetings_orgagents.register, { principalId: "eve", name: "Eve", connector: "eve" });
    const m = await t.as("ada").mutation(api.meetings_meetings.create, { title: "Triage", access: "invited", invited: ["grace"] });
    await t.as("ada").mutation(api.meetings_calls.join, { code: m.code });

    await t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL });
    const added = await t.as("ada").action(api.meetings_orgagents.add, { code: m.code, principalId: "eve" });
    assert.deepEqual([added.status, added.sessionId], ["started", "mtg_ses_1"]);
    assert.ok(stub.calls.some((c) => c.capability === "eve.meetings.join" && c.grantRef === GRANT));

    await t.as("ada").mutation(api.orgeve.save, { grantRef: GRANT, ...ALL, meetings: false });
    const removed = await t.as("ada").action(api.meetings_orgagents.remove, { code: m.code, principalId: "eve" });
    assert.equal(removed.status, "removed");
    assert.ok(stub.calls.some((c) => c.capability === "eve.meetings.leave" && c.grantRef === GRANT), "ending her work is always possible");
    await assert.rejects(t.as("ada").action(api.meetings_orgagents.add, { code: m.code, principalId: "eve" }), (e) => code(e) === "FAILED_PRECONDITION");
  } finally {
    await t.close();
  }
});
