/**
 * Workspace permissions, least privilege first: each role lists exactly what it holds, and each is
 * the one below it plus more. Nothing is granted broadly and narrowed later; `_authz.ts` adds only the
 * conversation rules (private channels, DMs, the agent's queue).
 *
 *   guest   works inside the conversations it was added to: read, write messages and files there,
 *           mark read, leave, presence. It cannot see public channels, start conversations, invite
 *           people into channels, read plans or the workspace activity.
 *   member  also creates and joins channels, starts DMs and groups, manages channels it is in, reads
 *           project plans and the workspace activity.
 *   admin   also adds the room agent and manages members (FeltKit's tenant.members.manage).
 *   owner   also seeds the sample workspace and renames the workspace (tenant.*).
 */
export const GUEST_BASE = ["workspaces.read", "channels.read", "channels.leave", "channels.markRead", "messages.read", "messages.write", "files.read", "files.write", "presence.write"];
// EVE (feltkit/foundry.ts, fleet.ts) is asked in any room, like a colleague: `@eve <objective>`. Asking it needs
// nothing beyond posting in the room. EVE then works under the grant of the person who asked, so everyone who can
// post holds the fleet permissions EVE uses; who may *see* the work is the room's rule (feltkit/_foundry.ts).
export const FOUNDRY = ["foundry.read", "foundry.run", "fleet.read", "fleet.operate", "feltkit.agent.read", "feltkit.agent.write"];
export const GUEST = [...GUEST_BASE, ...FOUNDRY];
// Deploying (feltkit/deploy.ts; Vercel preferred, every FeltKit deploy target available) is an ordinary capability, the
// same for a person and for EVE: members deploy previews (and artifact-only builds) to a target the workspace
// authorized; production needs `deploy.production` (owners and admins) on a target that allows it, and an agent's
// production call also waits for a person's approval of that exact call.
export const MEMBER = [...GUEST, "channels.create", "channels.join", "channels.converse", "channels.manage", "plans.read", "activity.read", "deploy.read", "deploy.preview"];
// Admins also bring EVE and the fleet into the workspace (FeltKit's activation of an agent's worker), choose which
// deploy targets it may use, and deploy to production.
export const ADMIN = [...MEMBER, "agents.manage", "tenant.members.manage", "feltkit.workers.write", "deploy.manage", "deploy.production"];
export const OWNER = [...ADMIN, "workspaces.seed", "tenant.*"];
