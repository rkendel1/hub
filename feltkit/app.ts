/**
 * Boundry Hub: one FeltKit application that brings the Boundry products' work together.
 *
 * One application identity, one sign-in, one session, one set of roles. The products' domain code lives in
 * modules/<module>/ (imported by scripts/port-module.mjs, with provenance in modules/<module>/SOURCE.json) and is
 * loaded through the one-line entries in this directory (feltkit/<module>_<file>.ts). Every module's functions keep
 * their own authorization checks (ownership, participation, workspace grants); this file declares, once, which
 * permissions each role holds, and every module's permissions are prefixed with the module's name, so a grant in
 * one module never opens another module's functions.
 *
 * Platform services stay outside: AuthBoundry decides identity and delegated authority, AppBoundry runs and
 * distributes applications, Organizational EVE orchestrates agents, AppPort carries contracts. Hub's server calls
 * them through FeltKit's integrations; the browser never does.
 */
import { feltkit, setting } from "@feltdb/feltkit";
import { artifact } from "#target";
import { singleSignOn } from "./_sso.js";
import { scoped } from "./_modules.ts";
import { OWNER as MYWORK_OWNER, BRIDGE as MYWORK_BRIDGE, XADAPTER as MYWORK_XADAPTER } from "../modules/mywork/server/_roles.ts";
import { AGENT_CAPABILITIES as MYWORK_AGENT_CAPABILITIES, CAPABILITIES as MYWORK_CAPABILITIES } from "../modules/mywork/server/_authority.ts";
import { GUEST_BASE as MP_GUEST_BASE, MEMBER as MP_MEMBER, ADMIN as MP_ADMIN, OWNER as MP_OWNER, FOUNDRY as MP_FOUNDRY } from "../modules/multiplayer/server/_roleTable.ts";

/** The deployment's single sign-on (feltkit/_sso.ts): with it, the only way in. */
const sso = artifact ? null : singleSignOn();

// ---- Canvas (modules/canvas, from collab-space) ---------------------------------------------------------------------
// Workspaces, canvases, objects, sessions, decisions, commitments. Who may read or change a given workspace is decided
// by that workspace's grants (modules/canvas/server/_access.ts) on every call; the role only lets a person or agent
// reach the functions at all. Agents are participants, never owners: they cannot create workspaces.
const CANVAS_MEMBER = ["canvas.workspaces.*"];
const CANVAS_AGENT = ["canvas.workspaces.read", "canvas.workspaces.write", "canvas.workspaces.request"];

// ---- Meetings (modules/meetings, from meetings) --------------------------------------------------------------------
// Meetings, calls (media and signaling), chat, captions, notes, observations, action items, decisions, recaps. Who may
// see or change a meeting is decided per meeting (host, invitees, participants: modules/meetings/server/_meeting.ts).
// An external agent attends only when an administrator registered it (meetings_orgAgents), whoever invites it.
const MEETINGS_MEMBER = [
  "meetings.meetings.*", "meetings.agents.read", "meetings.agents.add", "meetings.observations.*", "meetings.chat.*", "meetings.captions.*",
  "meetings.notes.*", "meetings.signal.*", "meetings.media.*", "meetings.actions.*", "meetings.decisions.*", "meetings.summaries.*",
  "meetings.search.*", "meetings.recording.*", "meetings.ai.*",
  // The organization's EVE asked through the eve integration, where Hub's administrators placed her (feltkit/orgeve.ts).
  "meetings.eve.work",
  // A person's chat line queues the agents.notify job as that person, and it runs as them (the handler re-checks).
  "jobs.create", "jobs.execute", "files.delete", "notifications.*", "feltkit.agent.*",
];
const MEETINGS_AGENT = [
  "meetings.meetings.read", "meetings.meetings.attend", "meetings.observations.read", "meetings.chat.*", "meetings.notes.*",
  "meetings.actions.*", "meetings.decisions.*", "meetings.summaries.*", "meetings.search.*", "notifications.read", "feltkit.agent.*",
];
const MEETINGS_ADMIN = [
  "meetings.agents.*", "meetings.settings.*", "meetings.maintenance.*", "intelligence.*", "credential.*", "configuration.*", "apikeys.*",
  "files.delete", "notifications.send", "jobs.*", "schedules.*",
];

// ---- My Work (modules/mywork, from personalOS) -----------------------------------------------------------------------
// A person's own conversations, assistant, tasks, projects, memory, documents, briefing, research, reminders, outbox
// and the action log with its approvals. Every record has an owner and every function checks it (_ops.ts ownerOnly):
// in the product every account was the "owner" of their own data; in Hub every member is, for their own records only.
const MYWORK_MEMBER = scoped("mywork", MYWORK_OWNER);

// ---- Workspaces (modules/multiplayer, from multiplayer) --------------------------------------------------------------
// Slack-like workspaces: channels, direct messages, threads, files, presence, the room agent. A workspace is a FeltKit
// tenant: FeltKit owns workspaces, memberships, invitations and the caller's role in the session's workspace, and
// Multiplayer's own policy (modules/multiplayer/server/_authz.ts, below) decides each conversation. The workspace roles
// are held only inside a workspace, beside the account's roles; their names start with "workspace-" so they never
// meet Hub's account roles. EVE Foundry, the fleet and deploys are not part of Hub (docs/MIGRATION.md), so their
// permissions are left out.
const withoutFoundry = (list: readonly string[]) => list.filter((p) => !MP_FOUNDRY.includes(p) && !p.startsWith("deploy.") && p !== "feltkit.workers.write");
const MP_WORKSPACE = {
  "workspace-guest": scoped("multiplayer", withoutFoundry(MP_GUEST_BASE)),
  "workspace-member": scoped("multiplayer", withoutFoundry(MP_MEMBER)),
  "workspace-admin": scoped("multiplayer", withoutFoundry(MP_ADMIN)),
  "workspace-owner": scoped("multiplayer", withoutFoundry(MP_OWNER)),
  // The room agent and any agent an admin adds to a workspace.
  "workspace-agent": scoped("multiplayer", ["agents.work", "messages.read", "messages.write", "plans.read", "plans.write", "presence.write", "notifications.send", "channels.manage"]),
};

/** What Multiplayer's own authorization decides (the request as FeltKit hands it to `authorize`). */
const MULTIPLAYER_EVENTS = new Set(["conversation.typing"]);
const MULTIPLAYER_AGENTS = new Set(["agent/multiplayer-assistant", "agent/personalos"]);
function isMultiplayer(r: { function: string; kind: string }): boolean {
  if (r.kind === "observe") return MULTIPLAYER_EVENTS.has(r.function);
  if (r.kind === "integration") return r.function.startsWith("personalos.");
  return r.function.startsWith("multiplayer_") || MULTIPLAYER_AGENTS.has(r.function);
}

/** What every signed-in person holds, from every module. */
const MEMBER = [
  ...CANVAS_MEMBER,
  ...MEETINGS_MEMBER,
  ...MYWORK_MEMBER,
  // FeltKit services used through the modules' own functions, which check the record first.
  "files.read", "files.write", "notifications.read", "notifications.update", "integrations.use", "feltkit.agent.write",
  // Posting a message emits Multiplayer's message.posted webhook, authorized as the person who posted it.
  "webhooks.emit", "webhooks.deliver",
  // The organization's EVE where Hub's administrators made her available (feltkit/orgeve.ts).
  "orgeve.use",
];
const unique = (...lists: readonly string[][]) => [...new Set(lists.flat())];

export const app = feltkit({
  name: "boundry-hub",
  description: "Boundry Hub: your work, meetings, canvases and organization in one application.",
  roles: {
    member: unique(MEMBER),
    // My Work: read-only access to a person's own records (used to prove refusals; a shared view later).
    viewer: scoped("mywork", ["conversations.read", "tasks.read", "memory.read", "projects.read", "actions.read", "briefing.read", "settings.read", "documents.read"]),
    // My Work's service principals. None of them is a person; no session can be signed in as the agents.
    bridge: scoped("mywork", MYWORK_BRIDGE),
    identitylinker: scoped("mywork", ["identity.resolve", "identity.link", "links.write"]),
    anywhere: scoped("mywork", ["anywhere.agent", "jobs.create", "jobs.execute", "notifications.send", "webhooks.emit", "webhooks.deliver"]),
    xadapter: scoped("mywork", MYWORK_XADAPTER),
    // Agents (an API key or agent session holding this role). Each module still decides per record: a Canvas workspace's
    // grants, a meeting's registration of the organization's agents.
    agent: [...new Set([...CANVAS_AGENT, ...MEETINGS_AGENT, "files.read", "files.write", "notifications.read", "notifications.update"])],
    // Operators of the deployment: configuration, credentials, schedules, the organization's agents. Grants no content.
    admin: unique(MEETINGS_ADMIN, ["webhooks.*", "feltkit.operations.*", "feltkit.authority.agents", "orgeve.settings.read", "orgeve.settings.write"]),
    // Meetings' own agents, each holding only what its work needs, as its own principal (modules/meetings/server/agents.ts).
    scribe: ["meetings.scribe.run", "notifications.send"],
    assistant: ["meetings.assistant.run"],
    janitor: ["meetings.janitor.run", "notifications.send"],
    ...MP_WORKSPACE,
    // Multiplayer's connected PersonalOS participant (@personalos) and the signed events PersonalOS sends back. Dormant
    // until an operator configures PERSONALOS_URL and an admin adds it to a workspace.
    personalos: scoped("multiplayer", ["personalos.work", "personalos.call", "messages.read", "messages.write", "presence.write", "notifications.send", "webhooks.emit", "webhooks.deliver"]),
    "personalos-events": ["webhooks.receive", "multiplayer.personalos.events"],
  },
  // One account per person. With single sign-on configured it is the only way in; a new account is a member. An
  // AppBoundry host serves no built-in accounts: people sign in through its AuthBoundry, so the artifact declares none.
  auth: {
    ...(artifact ? {} : { accounts: { roles: ["member"], ...(sso ? { password: false } : {}) } }),
    ...(sso ? { providers: sso.providers } : {}),
    // When a session ends (sign-out, revocation, expiry), the connections it held in a call end at once.
    onSessionEnd: "meetings_calls:sessionEnded",
    // Multiplayer's workspaces. The first role is the highest; whoever creates a workspace holds it.
    tenant: { name: "workspace", roles: ["workspace-owner", "workspace-admin", "workspace-member", "workspace-guest", "workspace-agent"] },
  },
  // Multiplayer's conversation policy (who reads and writes each channel and direct message) for everything of its own:
  // its functions, its typing events, its agents' runs and its PersonalOS integration. Every other module authorizes
  // inside its own functions. Loaded on first use: it imports the module's collections.
  authorize: async (request) => (isMultiplayer(request) ? (await import("../modules/multiplayer/server/_authz.ts")).authorize(request) : true),
  dev: {
    users: [
      { id: "ada", name: "Ada Lovelace", roles: ["member", "admin"] },
      { id: "lin", name: "Lin Chen", roles: ["member"] },
      { id: "grace", name: "Grace Hopper", roles: ["member"] },
      { id: "alan", name: "Alan Turing", roles: ["member"] },
      { id: "guest", name: "Read-only guest", roles: ["viewer"] },
    ],
  },
  activity: { record: "errors" },
  // AuthBoundry decides delegated work (My Work's connected surfaces and agents acting for a person): a private local
  // AuthBoundry without AUTHBOUNDRY_URL, the hosted one with it. The executor keeps My Work's principal so the grants
  // people already gave keep matching.
  authority: {
    local: true,
    url: { env: "AUTHBOUNDRY_URL" },
    capabilities: [...MYWORK_CAPABILITIES, ...MYWORK_AGENT_CAPABILITIES],
    application: { env: "AUTHBOUNDRY_APPLICATION", development: "boundry-hub" },
    checkCredential: "credential-ref:authboundry-check",
    executor: { principal: "agent:personalos", type: "agent" },
    insecureLoopback: true,
  },
  // The model, by Resolver reference in production (changed there without a redeploy).
  agent: { model: { production: "ref://prod/personalos/model", ...(setting("PERSONALOS_MODEL_REF") ? { development: setting("PERSONALOS_MODEL_REF") as `ref://${string}` } : {}) } },
  services: {
    files: { maxBytes: 10 * 1024 * 1024 },
    notifications: { types: ["mention", "reply", "meeting.invited", "actionitem.assigned", "actionitem.due", "recap.ready", "reminder.due", "checkin.daily", "review.weekly", "outbox.result", "agent.replied"] },
    jobs: {
      handlers: {
        "maintenance.sweep": "meetings_maintenance:sweep", "agents.notify": "meetings_orgagents:notify",
        "reminder.fire": "mywork_reminders:fire", "checkin.fire": "mywork_checkins:fire", "review.fire": "mywork_weekly:fire",
        "research.step": "mywork_research:step", "invocation.process": "mywork_invocations:process", "x.poll": "mywork_xsurface:poll",
        "x.reply": "mywork_xsurface:deliver", "anywhere.follow": "mywork_anywhere:follow", "outbox.deliver": "mywork_outbox:deliver", "eve.follow": "mywork_eve:follow",
        "orgeve.request": "orgeve:request", "orgeve.follow": "orgeve:follow",
      },
    },
    // Signed outbound events to endpoints an operator registers (My Work).
    // Multiplayer: message.posted out; PersonalOS's signed interaction.updated in, as personalos-events.
    webhooks: {
      events: ["task.completed", "reminder.fired", "document.added", "interaction.updated", "message.posted"],
      inbound: { personalos: { handler: "multiplayer_personalos:inbound", roles: ["personalos-events"] } },
    },
    schedules: true,
    configuration: true,
    // An API key holds the agent role: that is how an agent outside this deployment attends a meeting.
    apiKeys: { roles: ["agent"] },
    intelligence: true,
  },
  components: {
    // Canvas's discovery edge: the discovery document, workspace URLs with content negotiation, and its REST API.
    discovery: {
      entry: "modules/canvas/components/discovery.ts",
      routes: ["/.well-known/collab-space", "/w/", "/v1/"],
      principal: { id: "component:discovery", roles: [] },
      network: "egress",
      description: "Canvas: discovery document, workspace URLs with content negotiation, and the versioned REST API.",
    },
  },
});
