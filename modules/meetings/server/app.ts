/**
 * Meetings: video calls in the browser, with chat, reactions, live captions and recaps,
 * that people and agents attend together.
 *
 * Every meeting, call, attendee, chat line, caption and note lives in this app's one FeltDB
 * instance. Audio and video travel browser-to-browser (WebRTC); FeltDB carries only the
 * signaling that connects them. Agents never touch media: they attend through AppPort/MCP
 * and read the same timeline (chat + captions) people see.
 */
import { s } from "@feltdb/feltkit";
import demo from "../demo.json";


// This product now runs inside Boundry Hub: its roles, services and components are declared once, in
// feltkit/app.ts. This file keeps the module's collections.
import { app } from "../../../feltkit/app.ts";
export { app };

/**
 * The organization's agents: the external agent identities (an API key or agent session holding the `agent` role) this
 * organization has registered to attend its meetings, such as Eve. An administrator registers, describes and disables
 * them (feltkit/orgagents.ts). An external agent that is not registered and active attends nothing here, whoever
 * invites it. Registration says the organization owns the agent; it grants no authority beyond the agent role, and
 * none in any other application: what the agent may do elsewhere is decided there, under people's delegations.
 * One deployment of Meetings is one organization (the app has no tenants).
 */
export const orgAgents = app.collection(
  "meetings_orgAgents",
  {
    principalId: s.string({ minLength: 1, maxLength: 120 }),
    name: s.string({ minLength: 1, maxLength: 60 }),
    purpose: s.optional(s.string({ maxLength: 300 })),
    // Where the agent executes and who answers for it, as the organization describes it (shown to participants).
    operatedBy: s.optional(s.string({ maxLength: 200 })),
    status: s.enum(["active", "disabled"] as const),
    // How the agent's execution is started when a host adds it to a meeting: "eve" is the Eve application
    // (integration `eve` below). Without one, adding the agent only invites it.
    connector: s.optional(s.enum(["eve"] as const)),
    // The work grant the agent's application issued to this organization's Meetings (a reference, not a secret): named
    // in every call, so that application authorizes each join or leave under it.
    connectorGrant: s.optional(s.string({ maxLength: 120 })),
    registeredById: s.string(),
    registeredByName: s.string(),
    registeredAt: s.number(),
    changedById: s.optional(s.string()),
    changedAt: s.optional(s.number()),
  },
  { unique: [["principalId"]] },
);

/** An organization agent in one meeting: who added it, and whether its execution started (or why not). */
export const agentParticipation = app.collection(
  "meetings_agentParticipation",
  {
    meetingId: s.ref("meetings_meetings"),
    principalId: s.string(),
    addedById: s.string(),
    addedByName: s.string(),
    addedAt: s.number(),
    status: s.enum(["invited", "started", "failed", "removed"] as const),
    sessionId: s.optional(s.string({ maxLength: 120 })),
    detail: s.optional(s.string({ maxLength: 500 })),
    removedAt: s.optional(s.number()),
    // The last timeline entry delivered to the agent's running session (orgagents:notify).
    notifiedSeq: s.optional(s.integer()),
  },
  { indexes: [{ fields: ["meetingId"] }] },
);

/** When housekeeping last ran (feltkit/agents.ts, the janitor): one record. */
export const housekeeping = app.collection("meetings_housekeeping", { key: s.string({ maxLength: 16 }), lastAt: s.number() }, { unique: [["key"]] });

/** A meeting: a stable room with a short code. Calls happen in it, one at a time. */
export const meetings = app.collection(
  "meetings_meetings",
  {
    code: s.string({ minLength: 12, maxLength: 12 }), // abc-defg-hij
    title: s.string({ minLength: 1, maxLength: 120 }),
    hostId: s.string(),
    hostName: s.string(),
    // link: anyone signed in who has the code (people or agents). invited: the host and the listed principal ids.
    access: s.enum(["link", "invited"] as const),
    invited: s.array(s.string()),
    // Which agents may attend: only those the host listed in `invited` (approved), or any agent holding the link (open).
    agents: s.optional(s.enum(["approved", "open"] as const)),
    scheduledFor: s.optional(s.number()),
    // The meeting this one continues, set by the host (never inferred): "what did we decide last time" reads it.
    previousMeetingId: s.optional(s.string()),
    // Closed by "End meeting" (feltkit/meetings.ts endMeeting): nobody may join until the host reopens it. Everything
    // it kept stays. `closed` is the state; who and when are kept for the page that tells people it ended.
    closed: s.optional(s.boolean()),
    closedAt: s.optional(s.number()),
    closedByName: s.optional(s.string()),
    createdAt: s.number(),
  },
  { unique: [["code"]], indexes: [{ fields: ["hostId"] }] },
);

/** One call in a meeting: starts when the first person joins, ends when the last person leaves. */
export const calls = app.collection(
  "meetings_calls",
  {
    meetingId: s.ref("meetings_meetings"),
    number: s.integer({ minimum: 1 }),
    startedAt: s.number(),
    endedAt: s.optional(s.number()),
    // True until the call ends: the maintenance sweep finds calls nobody is writing to without scanning history.
    open: s.optional(s.boolean()),
    // The latest recording of this call. Recording is the host's browser capturing the call (feltkit/recording.ts);
    // everyone sees that it is on, and the call keeps who started it and when.
    recording: s.optional(s.object({ by: s.string(), byName: s.string(), startedAt: s.number(), stoppedAt: s.optional(s.number()) })),
    // The last time a person showed activity (feltkit/_presence.ts noteActivity); the call's start until then. Agents never set it.
    lastActivityAt: s.optional(s.number()),
    // While the "Still here?" prompt is showing: when the call ends unless a person shows activity. 0 or absent: no prompt.
    idleEndsAt: s.optional(s.number()),
  },
  { unique: [["meetingId", "number"]], indexes: [{ fields: ["meetingId"] }, { fields: ["open"] }] },
);


/**
 * The meeting's timeline, in one order: chat, captions (what people said), reactions, notes
 * (agents' and people's notes for the recap) and joins/leaves. `seq` is per meeting.
 */
export const entries = app.collection(
  "meetings_entries",
  {
    meetingId: s.ref("meetings_meetings"),
    callId: s.optional(s.string()),
    seq: s.integer({ minimum: 1 }),
    kind: s.enum(["chat", "caption", "reaction", "note", "system", "observation"] as const),
    authorId: s.string(),
    authorName: s.string(),
    authorKind: s.enum(["person", "agent"] as const),
    text: s.string({ minLength: 1, maxLength: 4000 }),
    createdAt: s.number(),
  },
  { indexes: [{ fields: ["meetingId", "seq"] }, { fields: ["callId"] }] },
);

/**
 * TURN relay credentials, from a TURN provider's API (the shape of Cloudflare Realtime's
 * `POST /v1/turn/keys/{key}/credentials/generate-ice-servers`). The provider's API token stays in
 * FeltKit's credential custody (`credential-ref:turn`; in production `FELTKIT_CREDENTIAL_TURN`); the
 * browser only ever sees short-lived relay credentials, issued to people in a live call
 * (feltkit/media.ts). `TURN_API_URL` is the key's URL, e.g. https://rtc.live.cloudflare.com/v1/turn/keys/<id>.
 * Development: `node scripts/turn-api-dev.mjs` in front of a local coturn.
 */
const IceServer = s.object({ urls: s.union([s.string(), s.array(s.string())]), username: s.optional(s.string()), credential: s.optional(s.string()) });
export const turn = app.integration("turn", {
  description: "Short-lived TURN relay credentials for calls.",
  baseUrl: { env: "TURN_API_URL", development: "http://127.0.0.1:4790/v1/turn/keys/dev" },
  credential: "credential-ref:turn",
  timeoutMs: 5000,
  operations: {
    iceservers: {
      method: "POST",
      path: "/credentials/generate-ice-servers",
      input: { ttl: s.integer({ minimum: 60, maximum: 86_400 }) },
      output: s.object({ iceServers: s.union([IceServer, s.array(IceServer)]) }),
      effect: "observation",
      readOnly: true,
      access: "meetings.media.ice",
      expose: false, // only through media:iceServers, which checks the caller is in a live call
    },
  },
});

/**
 * The Eve application, as this organization's connector for Eve: starting her execution for a meeting when a host adds
 * her, and ending it when she is removed. Meetings calls it with its own API key for that application
 * (`credential-ref:eve`; in production `FELTKIT_CREDENTIAL_EVE`), which may only ask Eve to join or leave a meeting.
 * What Eve may do there comes from the organization's delegation in the Eve application, never from this key.
 */
const AppPortRequest = {
  protocol: s.literal("appport/1"),
  type: s.literal("request"),
  requestId: s.string(),
  capability: s.object({ name: s.string(), version: s.integer() }),
  invocation: s.object({ grantRef: s.string() }),
  idempotencyKey: s.optional(s.string()),
};
const AppPortResponse = s.object({ ok: s.boolean(), output: s.optional(s.unknown()), error: s.optional(s.object({ code: s.string(), message: s.string() })) });
export const eveApp = app.integration("eve", {
  description: "The organization's Eve application: start or end Eve's work for a meeting, and ask her for work from a workspace (AppPort, under the grant it issued to Hub).",
  baseUrl: { env: "EVE_APP_URL", development: "http://127.0.0.1:3300" },
  credential: "credential-ref:eve",
  timeoutMs: 15000,
  operations: {
    join: {
      method: "POST",
      path: "/appport",
      input: { ...AppPortRequest, input: s.object({ code: s.string(), title: s.string(), requestedBy: s.object({ id: s.string(), name: s.string() }) }) },
      output: AppPortResponse,
      effect: "consequential",
      access: "meetings.agents.add",
      expose: false, // only through orgagents:add, which checks the host and the organization's registry
    },
    notify: {
      method: "POST",
      path: "/appport",
      input: { ...AppPortRequest, input: s.object({ code: s.string(), entries: s.array(s.object({ seq: s.integer(), kind: s.string(), from: s.string(), fromKind: s.string(), text: s.string() })) }) },
      output: AppPortResponse,
      effect: "consequential",
      access: "meetings.agents.add",
      expose: false,
    },
    leave: {
      method: "POST",
      path: "/appport",
      input: { ...AppPortRequest, input: s.object({ code: s.string() }) },
      output: AppPortResponse,
      effect: "consequential",
      access: "meetings.agents.add",
      expose: false,
    },
    // The same connection, for the rest of Hub: a workspace conversation asks the organization's EVE for work
    // (feltkit/orgeve.ts). One connection of kind Hub in Org EVE holds these and the meeting capabilities.
    request: {
      method: "POST",
      path: "/appport",
      input: { ...AppPortRequest, input: s.object({ message: s.string({ minLength: 1, maxLength: 8000 }), reference: s.optional(s.string({ maxLength: 300 })), idempotencyKey: s.optional(s.string({ maxLength: 120 })) }) },
      output: AppPortResponse,
      effect: "consequential",
      access: "meetings.eve.work",
      expose: false, // only through feltkit/orgeve.ts's jobs, for a request a person made in a conversation
    },
    read: {
      method: "POST",
      path: "/appport",
      input: { ...AppPortRequest, input: s.object({ session: s.string({ maxLength: 160 }), run: s.optional(s.string({ maxLength: 160 })) }) },
      output: AppPortResponse,
      effect: "observation",
      readOnly: true, // AppPort takes every request, reads included, as a POST
      access: "meetings.eve.work",
      expose: false,
    },
  },
});
