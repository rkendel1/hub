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
import { feltkit } from "@feltdb/feltkit";
import { singleSignOn } from "./_sso.js";

/** The deployment's single sign-on (feltkit/_sso.ts): with it, the only way in. */
const sso = singleSignOn();

// ---- Canvas (modules/canvas, from collab-space) ---------------------------------------------------------------------
// Workspaces, canvases, objects, sessions, decisions, commitments. Who may read or change a given workspace is decided
// by that workspace's grants (modules/canvas/server/_access.ts) on every call; the role only lets a person or agent
// reach the functions at all. Agents are participants, never owners: they cannot create workspaces.
const CANVAS_MEMBER = ["canvas.workspaces.*"];
const CANVAS_AGENT = ["canvas.workspaces.read", "canvas.workspaces.write", "canvas.workspaces.request"];

/** What every signed-in person holds, from every module. */
const MEMBER = [
  ...CANVAS_MEMBER,
  // FeltKit services used through the modules' own functions, which check the record first.
  "files.read", "files.write", "notifications.read", "notifications.update", "integrations.use", "feltkit.agent.write",
];

export const app = feltkit({
  name: "boundry-hub",
  description: "Boundry Hub: your work, meetings, canvases and organization in one application.",
  roles: {
    member: MEMBER,
    agent: [...CANVAS_AGENT, "files.read", "files.write", "notifications.read", "notifications.update"],
    // Operators of the deployment. Grants no module content.
    admin: ["feltkit.operations.*"],
  },
  // One account per person. With single sign-on configured it is the only way in; a new account is a member.
  auth: { accounts: { roles: ["member"], ...(sso ? { password: false } : {}) }, ...(sso ? { providers: sso.providers } : {}) },
  dev: {
    users: [
      { id: "ada", name: "Ada Lovelace", roles: ["member", "admin"] },
      { id: "lin", name: "Lin Chen", roles: ["member"] },
      { id: "grace", name: "Grace Hopper", roles: ["member"] },
    ],
  },
  activity: { record: "errors" },
  services: {
    files: { maxBytes: 10 * 1024 * 1024 },
    notifications: { types: ["mention", "reply"] },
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
