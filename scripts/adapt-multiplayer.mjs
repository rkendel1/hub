#!/usr/bin/env node
/**
 * Adapt the mechanically imported Multiplayer (modules/multiplayer, from rkendel1/multiplayer) to run inside Hub.
 * Run after `scripts/port-module.mjs multiplayer ...`. Every edit names the text it expects and fails if it is not
 * there exactly as often as expected, so a changed source is noticed instead of half-adapted.
 *
 * What changes, and why:
 *   1. Workspace roles. Multiplayer's workspaces are FeltKit tenants, and in a session working in a workspace FeltKit
 *      gives the person the workspace role *beside* their account roles. Hub's account roles already include
 *      "member", "admin" and "agent", so Multiplayer's workspace roles are declared in Hub as "workspace-owner",
 *      "workspace-admin", "workspace-member", "workspace-guest" and "workspace-agent". Multiplayer's code keeps reading
 *      the short names: `localRole()` (server/_roles.ts) is applied where a role comes from FeltKit.
 *   2. The room agent. Meetings already has an agent named "assistant" with the principal "assistant"; Multiplayer's is
 *      "multiplayer-assistant" (agent and principal). Its @assistant handle is unchanged.
 *   3. Policy ids are application-wide: prefixed "multiplayer.". The policy that let an agent manage a conversation
 *      under an AuthBoundry delegation is not carried over: Hub's one AuthBoundry application is My Work's, and
 *      Multiplayer had no screen for granting that delegation (docs/MIGRATION.md).
 *   4. Not carried over (docs/MIGRATION.md): EVE Foundry, the fleet and deploys (they need EVE's runtime and native
 *      machine binaries Hub does not ship), the Workplace link (Hub is the navigation), the operator Studio link
 *      (operators use FeltKit's own console), and Multiplayer's own single sign-on and app shell (Hub's).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const hub = join(import.meta.dirname, "..");
const mod = join(hub, "modules", "multiplayer");

function edit(file, pairs) {
  const path = join(mod, file);
  let text = readFileSync(path, "utf8");
  for (const [from, to, times = 1] of pairs) {
    const n = text.split(from).length - 1;
    if (n !== times) throw new Error(`${file}: expected ${times}× ${JSON.stringify(from)}, found ${n}`);
    text = text.split(from).join(to);
  }
  writeFileSync(path, text);
}
const remove = (...paths) => { for (const p of paths) rmSync(join(p.startsWith("feltkit/") ? hub : mod, p), { force: true, recursive: true }); };

// 4. Not carried over.
for (const m of ["admin", "navigation", "deploy", "fleet", "foundry", "reports"]) remove(`server/${m}.ts`, `feltkit/multiplayer_${m}.ts`);
remove("server/_sso.ts", "components", "src/App.tsx", "src/main.tsx", "src/Foundry.tsx", "src/Deploy.tsx", "src/sso.ts", "src/theme.tsx");
for (const t of ["foundry", "deploy", "deployer", "fleet-capture", "navigation", "sso"]) remove(`tests/${t}.test.ts`);

// 1. Workspace roles.
writeFileSync(join(mod, "server", "_roles.ts"), `/**
 * Multiplayer's workspace roles inside Hub. FeltKit holds them as "workspace-<role>" (feltkit/app.ts), because in a
 * session working in a workspace the role is held beside the person's Hub account roles, and those already include
 * "member", "admin" and "agent". Multiplayer's code reads the short name: apply localRole where a role comes from
 * FeltKit, and hubRole where one goes to it.
 */
export const ROLE_PREFIX = "workspace-";
export const localRole = (role: string | null | undefined): string => (role?.startsWith(ROLE_PREFIX) ? role.slice(ROLE_PREFIX.length) : role ?? "");
export const hubRole = (role: string): string => (role.startsWith(ROLE_PREFIX) ? role : ROLE_PREFIX + role);
`);
edit("server/app.ts", [
  [`import { authorize } from "./_authz.js";\n`, ""],
  ["const GUEST_BASE = [", "export const GUEST_BASE = ["],
  ["const FOUNDRY = [", "export const FOUNDRY = ["],
  ["const GUEST = [", "export const GUEST = ["],
  ["const MEMBER = [", "export const MEMBER = ["],
  ["const ADMIN = [", "export const ADMIN = ["],
  ["const OWNER = [", "export const OWNER = ["],
]);
// Hub's feltkit/app.ts declares these roles, and this file imports Hub's app: the role table moves to its own file so
// Hub can read it without a cycle.
{
  const path = join(mod, "server", "app.ts");
  const text = readFileSync(path, "utf8");
  const start = text.indexOf("/**\n * Workspace permissions");
  const endMarker = `export const OWNER = [...ADMIN, "workspaces.seed", "tenant.*"];\n`;
  const end = text.indexOf(endMarker);
  if (start < 0 || end < start) throw new Error("server/app.ts: role table not found");
  writeFileSync(join(mod, "server", "_roleTable.ts"), text.slice(start, end + endMarker.length));
  writeFileSync(path, text.slice(0, start) + `export { GUEST_BASE, FOUNDRY, GUEST, MEMBER, ADMIN, OWNER } from "./_roleTable.ts";\n` + text.slice(end + endMarker.length));
}
edit("server/_authz.ts", [
  [`import { agentRequests,`, `import { localRole } from "./_roles.js";\nimport { agentRequests,`],
  ["  const role = tenant.role;", "  const role = localRole(tenant.role);"],
  ["workspaceName: tenant.name, role: tenant.role };", "workspaceName: tenant.name, role: localRole(tenant.role) };"],
  // 2. The room agent's run.
  [`"agent/assistant"`, `"agent/multiplayer-assistant"`],
]);
edit("server/me.ts", [
  [`import { app,`, `import { localRole } from "./_roles.js";\nimport { app,`],
  [`if (tenant.role !== "agent" && tenant.role !== "guest" &&`, `if (localRole(tenant.role) !== "agent" && localRole(tenant.role) !== "guest" &&`],
  ["await enterWorkspace(ctx, tenant.id, p, tenant.role, tenant.generation);", "await enterWorkspace(ctx, tenant.id, p, localRole(tenant.role), tenant.generation);"],
]);
edit("server/_ops.ts", [
  [`import { seatGeneration } from "./_authz.js";`, `import { seatGeneration } from "./_authz.js";\nimport { localRole } from "./_roles.js";`],
  [`return m.role === "eve" ? EVE_PRINCIPAL : m.principalId;`, `return localRole(m.role) === "eve" ? EVE_PRINCIPAL : m.principalId;`],
  // 2. The room agent: its own principal; @assistant stays its handle.
  [`export const ROOM_AGENT = "assistant";`, `export const ROOM_AGENT = "multiplayer-assistant";\nexport const ROOM_AGENT_HANDLE = "assistant";`],
  [`handle: ROOM_AGENT,`, `handle: ROOM_AGENT_HANDLE,`],
]);
edit("server/_foundry.ts", [
  [`import { readableChannels } from "./_authz.js";`, `import { readableChannels } from "./_authz.js";\nimport { localRole } from "./_roles.js";`],
  [`.some((m: any) => m.role === "eve")`, `.some((m: any) => localRole(m.role) === "eve")`],
  [`ctx.auth.tenant?.role ?? "guest"`, `localRole(ctx.auth.tenant?.role ?? "guest")`],
]);
// 3. Policies.
edit("server/policies.ts", [
  [`const moderator = { tenantRole: ["admin", "owner"] } as const;`, `const moderator = { tenantRole: ["workspace-admin", "workspace-owner"] } as const;`],
  [`  id: "channels.manage.admin-or-creator",`, `  id: "multiplayer.channels.manage.admin-or-creator",`],
  [`  id: "messages.edit.author",`, `  id: "multiplayer.messages.edit.author",`],
  [`  id: "messages.remove.author-or-moderator",`, `  id: "multiplayer.messages.remove.author-or-moderator",`],
]);
{
  const path = join(mod, "server", "policies.ts");
  const text = readFileSync(path, "utf8");
  const start = text.indexOf("// The room agent manages a conversation only for the person who created it");
  const end = text.indexOf("app.policy({\n  id: \"multiplayer.messages.edit.author\"");
  if (start < 0 || end < 0) throw new Error("policies.ts: the delegated policy was not found");
  writeFileSync(path, text.slice(0, start) + "// (Multiplayer's delegated-agent policy is not carried over into Hub: scripts/adapt-multiplayer.mjs.)\n\n" + text.slice(end));
}
// 2. The room agent.
edit("server/agents.ts", [
  [`app.agent("assistant", {`, `app.agent("multiplayer-assistant", {`],
  [`  roles: ["agent"],`, `  roles: ["workspace-agent"],`],
]);
edit("server/messages.ts", [
  [`p.principalId === ROOM_AGENT ? "assistant" :`, `p.principalId === ROOM_AGENT ? "multiplayer-assistant" :`],
]);

// Tests: the same roles and principal as above, nothing else.
edit("tests/helpers.ts", [[`{ email: \`\${who.id}@example.com\`, role });`, `{ email: \`\${who.id}@example.com\`, role: role.startsWith("workspace-") ? role : \`workspace-\${role}\` });`]]);
if (existsSync(join(mod, "tests", "functional.test.ts"))) edit("tests/functional.test.ts", [
  [`[[ws, "Acme", "owner"]]`, `[[ws, "Acme", "workspace-owner"]]`],
  [`(await t.tenancy!.membership(ws, "assistant"))?.role, "agent")`, `(await t.tenancy!.membership(ws, "multiplayer-assistant"))?.role, "workspace-agent")`],
  [`[["assistant", "agent", "success"]]`, `[["multiplayer-assistant", "agent", "success"]]`],
  [`(await t.tenancy!.membership(ws, GRACE.id))?.role, "member"`, `(await t.tenancy!.membership(ws, GRACE.id))?.role, "workspace-member"`],
]);
if (existsSync(join(mod, "tests", "security.test.ts"))) edit("tests/security.test.ts", [
  [`grace.addMember("assistant", "agent")`, `grace.addMember("multiplayer-assistant", "workspace-agent")`],
]);
// Tests, continued: workspace roles given to members are Hub's names; EVE and its fleet are not in Hub, so the parts of
// the membership-lifecycle test that ask EVE are left out (the rest of that test stays); the role-table test reads Hub's
// table (feltkit/app.ts), where accounts are "member" and operators "admin".
for (const file of ["functional", "security", "personalos", "membership-lifecycle", "policy-acceptance"].map((f) => `tests/${f}.test.ts`).concat("tests/helpers.ts")) {
  const path = join(mod, file);
  if (!existsSync(path)) continue;
  const text = readFileSync(path, "utf8")
    .replace(/(addPrincipal\([^\n]*?, )"(owner|admin|member|guest|agent)"\)/g, '$1"workspace-$2")')
    .replace(/((?:setMemberRole|setRole)\([^\n]*?, )"(owner|admin|member|guest|agent)"\)/g, '$1"workspace-$2")')
    .replace(/(invite\(\{ email: [^}\n]*?role: )"(owner|admin|member|guest|agent)"/g, '$1"workspace-$2"')
    .replace(/\{ id: "assistant", type: "agent"/g, '{ id: "multiplayer-assistant", type: "agent"')
    // The room agent's principal holds the roles its app.agent declares (server/agents.ts), not Hub's account "agent".
    .replace('displayName: "Assistant", roles: ["agent"] }', 'displayName: "Assistant", roles: ["workspace-agent"] }')
    .replace(/\{ name: "agent\/assistant" \}/g, '{ name: "agent/multiplayer-assistant" }')
    // Account roles: Multiplayer's "person" and "operator" are Hub's "member" and "admin".
    .replace(/roles: \["person", "operator"\]/g, 'roles: ["member", "admin"]')
    .replace(/roles: \["person"\]/g, 'roles: ["member"]');
  writeFileSync(path, text);
}
edit("tests/policy-acceptance.test.ts", [
  ["/No policy allows messages:remove/", "/No policy allows multiplayer_messages:remove/"],
  ["/No policy allows channels:setTopic/", "/No policy allows multiplayer_channels:setTopic/"],
  [`["messages.remove.author-or-moderator"]`, `["multiplayer.messages.remove.author-or-moderator"]`],
  // A managed policy names collections as the application declares them: Multiplayer's carry its prefix in Hub.
  [`resource: { collection: "channels", id: "channelId" }`, `resource: { collection: "multiplayer_channels", id: "channelId" }`],
]);
// Cases 8-10 delegated channels.manage to Multiplayer's agents through AuthBoundry, which Hub does not carry over (see
// 3. above): without a delegation, the agent is refused everywhere, and that is what is checked instead.
{
  const path = join(mod, "tests", "policy-acceptance.test.ts");
  let text = readFileSync(path, "utf8");
  const cut = (from, to, replacement) => {
    const a = text.indexOf(from), b = text.indexOf(to, a);
    if (a < 0 || b < 0) throw new Error(`policy-acceptance.test.ts: ${JSON.stringify(from.slice(0, 40))} not found`);
    text = text.slice(0, a) + replacement + text.slice(b);
  };
  cut("    // 8. An agent performs a delegated action", "    // 11. HTTP and MCP", `    // 8-10. (Hub) No AuthBoundry delegation to Multiplayer's agents: the agent is refused in every conversation and
    //       never touches people's messages.
    await rejects(agent.mutation(api.multiplayer_channels.setTopic, { channelId: launch, topic: "by the agent" }), "FORBIDDEN");
    await rejects(agent.mutation(api.multiplayer_channels.setTopic, { channelId: ops, topic: "overreach" }), "FORBIDDEN");
    const adaMsg = await ada.mutation(api.multiplayer_messages.send, { channelId: launch, text: "ada's words" });
    await rejects(agent.mutation(api.multiplayer_messages.edit, { messageId: adaMsg.id, text: "agent's words" }), "FORBIDDEN");
    await rejects(agent.mutation(api.multiplayer_messages.remove, { messageId: adaMsg.id }), "FORBIDDEN");
    await rejects(agent.mutation(api.multiplayer_channels.setTopic, { channelId: launch, topic: "after revocation" }), "FORBIDDEN");

`);
  cut("    const afterRevoke = byAgent[0];", "    const viaMcp =", "");
  writeFileSync(path, text);
}
// Hub's activity log keeps failed calls only (feltkit/app.ts activity.record "errors"), so a successful agent run leaves
// no entry there; that it ran once, as its own principal, is still checked by its reply below.
edit("tests/functional.test.ts", [
  [`    const runs = (await t.runtime.activity.list()).filter((e: any) => e.name === "agent/assistant");
    assert.deepEqual(runs.map((e: any) => [e.principal?.id, e.via, e.outcome]), [["multiplayer-assistant", "agent", "success"]]);`,
   `    const runs = (await t.runtime.activity.list()).filter((e: any) => e.name === "agent/multiplayer-assistant");
    assert.deepEqual(runs, [], "no failed run");`],
]);
edit("tests/membership-lifecycle.test.ts", [
  [`const FLEET = { id: "component:fleet", type: "service" as const, displayName: "Fleet", roles: ["fleet"] };\n`, ""],
  [`  await s.t.tenancy!.addPrincipal(by, FLEET, "fleet");\n  await s.t.tenancy!.addPrincipal(by, { id: \`worker:eve-eve-\${s.ws}\`, type: "agent", displayName: "EVE" }, "eve");\n  await s.ada.mutation(api.multiplayer_foundry.enable, {});\n`, ""],
  [`    await ada.mutation(api.multiplayer_messages.send, { channelId: priv, text: \`@eve \${"Write add.sh that adds two integers, then validate it."}\` });\n    const objective = (await ada.query(api.multiplayer_foundry.list, {})).find((o: any) => o.channelId === priv);\n    assert.ok(objective, "an objective in the private room");\n    assert.ok((await grace.query(api.multiplayer_foundry.list, {})).some((o: any) => o.id === objective.id), "Grace sees it while she is in the room");\n`, ""],
  [`    assert.ok(!(await back.query(api.multiplayer_foundry.list, {})).some((o: any) => o.id === objective.id), "Foundry objectives");\n    assert.equal(await back.query(api.multiplayer_foundry.detail, { id: objective.id }), null, "Foundry detail (null: as for anyone outside the room)");\n`, ""],
]);
{
  const path = join(mod, "tests", "security.test.ts");
  const text = readFileSync(path, "utf8");
  const start = text.indexOf(`test("the role table is least privilege`);
  const end = text.indexOf("\ntest(", start + 1);
  if (start < 0 || end < 0) throw new Error("security.test.ts: role-table test not found");
  writeFileSync(path, text.slice(0, start) + `test("the role table is least privilege: no wildcard grants to workspace roles, each role adds to the one below", async () => {
  const { app } = await import("../server/app.js");
  const roles = app.options.roles as unknown as Record<string, string[]>;
  const order = ["workspace-guest", "workspace-member", "workspace-admin", "workspace-owner"];
  for (const role of order.slice(0, 3)) assert.ok(!roles[role]!.some((p) => p === "*" || p.endsWith(".*")), \`\${role} holds no wildcard permission\`);
  for (let i = 1; i < order.length; i++) {
    const below = new Set(roles[order[i - 1]!]);
    assert.ok([...below].every((p) => roles[order[i]!]!.includes(p)), \`\${order[i]} includes everything \${order[i - 1]} holds\`);
  }
  // Admin-only and owner-only actions are permissions those roles alone hold.
  assert.ok(!roles["workspace-member"]!.includes("multiplayer.agents.manage") && roles["workspace-admin"]!.includes("multiplayer.agents.manage"));
  assert.ok(!roles["workspace-admin"]!.includes("multiplayer.workspaces.seed") && roles["workspace-owner"]!.includes("multiplayer.workspaces.seed"));
  // Webhooks: an account emits message.posted (and its deliveries are authorized as it); registering endpoints,
  // reading deliveries and replaying are the operator's alone. In Hub an account is "member", an operator "admin".
  for (const role of [...order, "workspace-agent"]) assert.ok(!roles[role]!.some((p) => p.startsWith("webhooks.")), \`\${role} holds no webhooks permission\`);
  assert.deepEqual(roles.member!.filter((p) => p.startsWith("webhooks.")).sort(), ["webhooks.deliver", "webhooks.emit"]);
  assert.ok(roles.admin!.includes("webhooks.*"));
});
` + text.slice(end + 1));
}

// 5. The workspace screen inside Hub's shell (src/pages/workspaces.tsx mounts it). Hub owns the brand, the theme, the
//    account and the development identity switcher, so Multiplayer's copies go; EVE's board and deploys are not in Hub.
//    Two things are added, both done by Hub's workflows (feltkit/workflows.ts): the workspace's shared canvas, in the
//    sidebar, and "Start meeting" on a conversation. Links to Hub's meetings (/m/<code>) open in Hub.
edit("src/Workspace.tsx", [
  [`import { Logo } from "./App";\n`, ""],
  [`import { ThemeToggle } from "./theme";\n`, ""],
  [`import { BoardScreen, EveRequest, useEnsureEve } from "./Foundry";\n`, ""],
  [`import { channelFromHash, conversationHash, workplaceReturnUrl } from "./navigation";`, `import { channelFromHash, conversationHash } from "./navigation";`],
  [`import { DeploymentCard, DeploymentsScreen, DeployTargets, OperatorSetup } from "./Deploy";\n`, `\n/** What Hub adds to a workspace (src/pages/workspaces.tsx): its Canvas board, a meeting from a conversation, links into Hub. */\nexport type HubHooks = { openBoard?: () => void; startMeeting?: (channelId: string) => void; navigate?: (path: string) => void };\n`],
  [`export function WorkspaceView(props: { workspaceId: string; me: Me; live: boolean; toasts: Toasts }) {`, `export function WorkspaceView(props: { workspaceId: string; me: Me; live: boolean; toasts: Toasts; hub?: HubHooks }) {`],
  [`useState<"chat" | "settings" | "account" | "board" | "deployments">(() => (location.hash === "#board" ? "board" : location.hash === "#deployments" ? "deployments" : "chat"));`, `useState<"chat" | "settings" | "account">("chat");`],
  [`  useEffect(() => { if (view === "board" || view === "deployments") history.replaceState(null, "", \`#\${view}\`); else if (location.hash === "#board" || location.hash === "#deployments") history.replaceState(null, "", location.pathname + location.search); }, [view]);\n`, ""],
  [`  // EVE is the room agent (@eve). The older room agents (@assistant, @personalos) are no longer offered; their code\n  // stays for workspaces that already have them, and \`@assistant\` now asks EVE (feltkit/messages.ts).\n  const hasEve = members.some((m) => m.handle === "eve");\n  useEnsureEve(workspaceId, isAdmin && Boolean(ws.data), hasEve, toasts);\n`, ""],
  [`          <Section title="EVE">\n            <ChanRow active={view === "board"} onClick={() => { setView("board"); setPane("chat"); setPanel(null); }} unread={0} mentions={0} icon="▦" label="Board" />\n            <ChanRow active={view === "deployments"} onClick={() => { setView("deployments"); setPane("chat"); setPanel(null); }} unread={0} mentions={0} icon="▲" label="Deployments" />\n          </Section>`,
   `          props.hub?.openBoard ? <Section title="Canvas">\n            <ChanRow active={false} onClick={() => props.hub!.openBoard!()} unread={0} mentions={0} icon="▦" label="Workspace board" />\n          </Section> : null`],
  [`        {view === "board" ? <BoardScreen onBack={() => setView("chat")} />\n        : view === "deployments" ? <DeploymentsScreen onBack={() => setView("chat")} toasts={toasts} />\n        : view !== "chat" ? (`, `        {view !== "chat" ? (`],
  [`<><section className="fk-section agent-box"><h3>EVE, the room agent</h3><p className="muted small">Mention <span className="mention">@eve</span> with an objective in any room. EVE plans it into tasks, runs each in its own Linux machine (unkernel), checks the results by running them, and answers in the thread. Everyone in the room sees the work under the message. {hasEve ? "EVE is in this workspace." : isAdmin ? "Adding EVE…" : "EVE joins the next time an admin opens this workspace."}</p></section><DeployTargets canManage={isAdmin} toasts={toasts} /><OperatorSetup toasts={toasts} /><TenantSettings /></>`, `<TenantSettings />`],
  [`onDetails={() => openPanel({ kind: "details" })} onAddMembers={() => setModal("addMembers")}`, `onDetails={() => openPanel({ kind: "details" })} onAddMembers={() => setModal("addMembers")} onStartMeeting={props.hub?.startMeeting}`],
  [`  // Back to Workplace (docs/NAVIGATION.md): only when this deployment names one; it carries the open conversation's id.\n  const workplace = useQueryState(api.multiplayer_navigation.workplace, {});\n  const origin = workplace.data?.origin ?? null;\n`, ""],
  [`      <div className="brand"><Logo /> <span className="brand-name">Multiplayer</span></div>\n`, `      <div className="brand"><span className="brand-name">{props.wsName}</span></div>\n`],
  [`        {origin && <a className="ghost workplace-link" data-testid="workplace-link" href={workplaceReturnUrl(origin, props.channelId ? { surface: "conversation", type: "conversation", id: props.channelId } : { surface: "conversations" })}>Workplace ↩</a>}\n`, ""],
  [`        {devUsers.length > 0 && devUsers.some((u) => u.id === auth.user?.id) && (\n          <select className="identity" value={auth.user?.id} onChange={(e) => void (e.target.value ? client.signInAsDevUser(e.target.value) : auth.signOut())} aria-label="Signed in as (development)">\n            {devUsers.filter((u) => u.type !== "agent").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}\n            <option value="">Sign out</option>\n          </select>\n        )}\n`, ""],
  [`        <ThemeToggle />\n`, ""],
  [`        {m.objectiveId && <EveRequest id={m.objectiveId} me={me} toasts={toasts} />}\n        {m.deploymentId && <DeploymentCard id={m.deploymentId} toasts={toasts} />}\n`, ""],
  [`onAddMembers: () => void; onBack: () => void; onTyping: (typing: boolean) => void }) {`, `onAddMembers: () => void; onBack: () => void; onTyping: (typing: boolean) => void; onStartMeeting?: (channelId: string) => void }) {`],
  [`          {c && c.kind !== "dm" && c.isMember && <button className="ghost small" onClick={props.onAddMembers}>Add people</button>}`, `          {c && c.isMember && props.onStartMeeting && <button className="ghost small" data-testid="start-meeting" onClick={() => props.onStartMeeting!(c.id)}>Start meeting</button>}\n          {c && c.kind !== "dm" && c.isMember && <button className="ghost small" onClick={props.onAddMembers}>Add people</button>}`],
  [`const re = /(\\*\\*[^*]+\\*\\*|@[a-z0-9-]+|https?:\\/\\/[^\\s)]+)/gi;`, `const re = /(\\*\\*[^*]+\\*\\*|@[a-z0-9-]+|https?:\\/\\/[^\\s)]+|\\/m\\/[a-z]{3}-[a-z]{4}-[a-z]{3}\\b)/gi;`],
  [`          else parts.push(<a key={m.index} href={t} target="_blank" rel="noreferrer noopener">{t}</a>);`, `          else if (t.startsWith("/")) parts.push(<a key={m.index} href={t} onClick={(e) => { if (!hubNavigate) return; e.preventDefault(); hubNavigate(t); }}>{t}</a>);\n          else parts.push(<a key={m.index} href={t} target="_blank" rel="noreferrer noopener">{t}</a>);`],
  [`function RichText({ text }: { text: string }) {`, `/** Hub's in-app navigation, for links to its own pages (set by WorkspaceView). */\nlet hubNavigate: ((path: string) => void) | undefined;\n\nfunction RichText({ text }: { text: string }) {`],
  [`  const { workspaceId, me, toasts } = props;\n`, `  const { workspaceId, me, toasts } = props;\n  hubNavigate = props.hub?.navigate;\n`],
]);
// 6. Its stylesheet applies only inside the module's subtree (src/pages/workspaces.tsx: .hub-mod-multiplayer).
execFileSync(process.execPath, [join(hub, "scripts", "scope-css.mjs"), join(mod, "src", "styles.css"), "hub-mod-multiplayer"]);
// 7. One sidebar (src/workspace-nav.tsx). Inside Hub the workspace draws no sidebar and no top bar of its own: Hub's
//    sidebar lists its conversations and screens, each an address (navigation.ts workspaceLocation), and the workspace
//    opens what the address names. Its shared canvas is the room's Canvas (Canvas module), named "Canvas": "Board" is
//    EVE's agent-activity screen, which is not carried over. Applied after step 6, so the stylesheet text is scoped.
edit("src/Workspace.tsx", [
  ["import { channelFromHash, conversationHash } from \"./navigation\";\n", "import { channelFromHash, conversationHash, workspaceLocation, type WorkspaceLocation } from \"./navigation\";\n"],
  ["/** What Hub adds to a workspace (src/pages/workspaces.tsx): its Canvas board, a meeting from a conversation, links into Hub. */\nexport type HubHooks = { openBoard?: () => void; startMeeting?: (channelId: string) => void; navigate?: (path: string) => void };\n", "/** What Hub adds to a workspace (src/pages/workspaces.tsx): its shared canvas, a meeting from a conversation, links into Hub. */\nexport type HubHooks = { openBoard?: () => void; startMeeting?: (channelId: string) => void; navigate?: (path: string) => void; openNavigation?: () => void };\n"],
  ["  hubNavigate = props.hub?.navigate;\n  const auth = useAuth();\n", "  hubNavigate = props.hub?.navigate;\n  // Inside Hub the workspace draws no sidebar and no top bar of its own: Hub's one sidebar lists its conversations and\n  // screens, each an address (navigation.ts workspaceLocation), and Hub's bar has the switcher, search and account.\n  const embedded = Boolean(props.hub);\n  const auth = useAuth();\n"],
  ["  useEffect(() => {\n    const onHash = () => { const id = channelFromHash(location.hash); if (id) { setView(\"chat\"); setChannelId(id); setPane(\"chat\"); } };\n    window.addEventListener(\"hashchange\", onHash);\n    return () => window.removeEventListener(\"hashchange\", onHash);\n  }, []);\n", ""],
  ["  const [modal, setModal] = useState<null | \"channel\" | \"dm\" | \"invite\" | \"addMembers\">(null);\n  const heartbeat = useMutation(api.multiplayer_presence.heartbeat);\n", "  const [modal, setModal] = useState<null | \"channel\" | \"dm\" | \"invite\" | \"addMembers\">(null);\n  // The address decides what is open: a conversation, or (inside Hub) one of the workspace's screens and dialogs.\n  const apply = (where: WorkspaceLocation) => {\n    if (!where) return;\n    if (where.kind === \"conversation\") { setView(\"chat\"); setChannelId(where.channelId); setPane(\"chat\"); setPanel((p) => (p?.kind === \"thread\" || p?.kind === \"details\" ? null : p)); return; }\n    if (!embedded) return;\n    if (where.kind === \"members\" || where.kind === \"activity\" || where.kind === \"inbox\") { setView(\"chat\"); setPanel({ kind: where.kind }); setPane(\"panel\"); }\n    else if (where.kind === \"search\") { setView(\"chat\"); setPanel({ kind: \"search\", q: where.q }); setPane(\"panel\"); }\n    else if (where.kind === \"settings\" || where.kind === \"account\") { setView(where.kind); setPane(\"chat\"); }\n    else if (where.kind === \"new-channel\") setModal(\"channel\");\n    else if (where.kind === \"new-message\") setModal(\"dm\");\n    else if (where.kind === \"invite\") setModal(\"invite\");\n    else if (where.kind === \"canvas\") {\n      // An action, not a place: the address goes back to the conversation first, so Back returns there and not to the canvas again.\n      history.replaceState(null, \"\", location.pathname + location.search);\n      props.hub?.openBoard?.();\n    }\n  };\n  useEffect(() => {\n    const on = () => apply(workspaceLocation(location.hash));\n    on();\n    window.addEventListener(\"hashchange\", on);\n    window.addEventListener(\"popstate\", on);\n    return () => (window.removeEventListener(\"hashchange\", on), window.removeEventListener(\"popstate\", on));\n  }, []);\n  // Leaving a screen or dialog opened by address returns the address to the open conversation (Hub's sidebar follows it).\n  const backToConversation = () => {\n    if (!embedded) return;\n    const target = channelId ? conversationHash(channelId) : \"\";\n    if (location.hash !== target) { history.replaceState(null, \"\", location.pathname + location.search + target); dispatchEvent(new PopStateEvent(\"popstate\")); }\n  };\n  const closeModal = () => { setModal(null); backToConversation(); };\n  const heartbeat = useMutation(api.multiplayer_presence.heartbeat);\n"],
  ["    if (view === \"chat\" && location.hash !== conversationHash(channelId)) history.replaceState(null, \"\", location.pathname + location.search + conversationHash(channelId));\n", "    // Inside Hub, an address naming a screen (#/members, \u2026) is left alone: it is what the sidebar shows as current.\n    const named = workspaceLocation(location.hash);\n    if (embedded && named && named.kind !== \"conversation\") return;\n    if (view === \"chat\" && location.hash !== conversationHash(channelId)) {\n      history.replaceState(null, \"\", location.pathname + location.search + conversationHash(channelId));\n      if (embedded) dispatchEvent(new PopStateEvent(\"popstate\"));\n    }\n"],
  ["  const openPanel = (p: Panel) => { setPanel(p); if (p) setPane(\"panel\"); };\n  const totalUnread = (chans.data ?? []).reduce((n, c) => n + c.unread, 0);\n", "  const openPanel = (p: Panel) => { setPanel(p); if (p) setPane(\"panel\"); };\n  // Open a conversation and make the address say so (inside Hub the sidebar marks it).\n  const openAt = (id: string) => { open(id); if (embedded) { history.replaceState(null, \"\", location.pathname + location.search + conversationHash(id)); dispatchEvent(new PopStateEvent(\"popstate\")); } };\n  const totalUnread = (chans.data ?? []).reduce((n, c) => n + c.unread, 0);\n"],
  ["    document.title = `${totalUnread ? `(${totalUnread}) ` : \"\"}${ws.data?.name ?? \"Multiplayer\"} \u00b7 Multiplayer`;\n", "    document.title = `${totalUnread ? `(${totalUnread}) ` : \"\"}${ws.data?.name ?? \"Multiplayer\"} \u00b7 ${embedded ? \"Boundry Hub\" : \"Multiplayer\"}`;\n"],
  ["  }, [totalUnread, ws.data?.name]);\n\n", "  }, [totalUnread, ws.data?.name]);\n  const showNav = () => (embedded ? props.hub?.openNavigation?.() : setPane(\"nav\"));\n\n"],
  ["    <div className={`app pane-${pane} ${panel ? \"with-panel\" : \"\"}`}>\n      <TopBar channelId={view === \"chat\" ? channelId : null} live={props.live} wsName={ws.data?.name ?? \"\u2026\"} onSearch={(q) => { setView(\"chat\"); openPanel({ kind: \"search\", q }); }} onInbox={() => { setView(\"chat\"); openPanel({ kind: \"inbox\" }); }} onNav={() => setPane(\"nav\")} onAccount={() => { setView(\"account\"); setPane(\"chat\"); }} />\n      <nav className=\"sidebar\" aria-label=\"Conversations\">\n", "    <div className={`app pane-${pane} ${panel ? \"with-panel\" : \"\"} ${embedded ? \"embedded\" : \"\"}`}>\n      {!embedded && <TopBar channelId={view === \"chat\" ? channelId : null} live={props.live} wsName={ws.data?.name ?? \"\u2026\"} onSearch={(q) => { setView(\"chat\"); openPanel({ kind: \"search\", q }); }} onInbox={() => { setView(\"chat\"); openPanel({ kind: \"inbox\" }); }} onNav={() => setPane(\"nav\")} onAccount={() => { setView(\"account\"); setPane(\"chat\"); }} />}\n      {!embedded && <nav className=\"sidebar\" aria-label=\"Conversations\">\n"],
  ["            <ChanRow active={false} onClick={() => props.hub!.openBoard!()} unread={0} mentions={0} icon=\"\u25a6\" label=\"Workspace board\" />\n", "            <ChanRow active={false} onClick={() => props.hub!.openBoard!()} unread={0} mentions={0} icon=\"\u25a6\" label=\"Workspace canvas\" />\n"],
  ["      </nav>\n", "      </nav>}\n"],
  ["            <header className=\"conv-head\"><button className=\"icon-btn back\" onClick={() => setPane(\"nav\")} aria-label=\"Back to conversations\">\u2039</button><h1>{view === \"settings\" ? \"Workspace settings\" : \"Your account\"}</h1><button className=\"ghost small\" onClick={() => setView(\"chat\")}>Back to conversations</button></header>\n", "            <header className=\"conv-head\"><button className=\"icon-btn back\" onClick={showNav} aria-label=\"Back to conversations\">\u2039</button><h1>{view === \"settings\" ? \"Workspace settings\" : \"Your account\"}</h1><button className=\"ghost small\" onClick={() => { setView(\"chat\"); backToConversation(); }}>Back to conversations</button></header>\n"],
  ["            onDetails={() => openPanel({ kind: \"details\" })} onAddMembers={() => setModal(\"addMembers\")} onStartMeeting={props.hub?.startMeeting} onBack={() => setPane(\"nav\")} onTyping={(typing) => void typingIn({ channelId, typing }).catch(() => undefined)} />\n", "            onDetails={() => openPanel({ kind: \"details\" })} onAddMembers={() => setModal(\"addMembers\")} onStartMeeting={props.hub?.startMeeting} onBack={showNav} onTyping={(typing) => void typingIn({ channelId, typing }).catch(() => undefined)} />\n"],
  ["            onClose={() => { setPanel(null); setPane(\"chat\"); }} onOpenThread={(rootId) => openPanel({ kind: \"thread\", rootId })} onOpenPlan={(id) => openPanel({ kind: \"plan\", id })}\n            onOpenChannel={(id, rootId) => { setChannelId(id); if (rootId) openPanel({ kind: \"thread\", rootId }); else { setPanel(null); setPane(\"chat\"); } }}\n", "            onClose={() => { setPanel(null); setPane(\"chat\"); backToConversation(); }} onOpenThread={(rootId) => openPanel({ kind: \"thread\", rootId })} onOpenPlan={(id) => openPanel({ kind: \"plan\", id })}\n            onOpenChannel={(id, rootId) => { setChannelId(id); if (rootId) openPanel({ kind: \"thread\", rootId }); else { setPanel(null); setPane(\"chat\"); } if (embedded) { history.replaceState(null, \"\", location.pathname + location.search + conversationHash(id)); dispatchEvent(new PopStateEvent(\"popstate\")); } }}\n"],
  ["      {modal === \"channel\" && <CreateChannel workspaceId={workspaceId} onClose={() => setModal(null)} onCreated={(id) => { setModal(null); open(id); }} toasts={toasts} />}\n      {modal === \"dm\" && <NewConversation workspaceId={workspaceId} me={me} members={members} onClose={() => setModal(null)} onOpen={(id) => { setModal(null); open(id); }} toasts={toasts} />}\n      {modal === \"invite\" && <Modal title=\"Invite people\" onClose={() => setModal(null)} wide><InvitationsPanel /></Modal>}\n", "      {modal === \"channel\" && <CreateChannel workspaceId={workspaceId} onClose={closeModal} onCreated={(id) => { setModal(null); openAt(id); }} toasts={toasts} />}\n      {modal === \"dm\" && <NewConversation workspaceId={workspaceId} me={me} members={members} onClose={closeModal} onOpen={(id) => { setModal(null); openAt(id); }} toasts={toasts} />}\n      {modal === \"invite\" && <Modal title=\"Invite people\" onClose={closeModal} wide><InvitationsPanel /></Modal>}\n"],
]);
edit("src/navigation.ts", [
  ["  return null;\n}\n", "  return null;\n}\n\n/**\n * Inside Hub, the workspace has no sidebar of its own: Hub's one sidebar lists the conversations and the workspace's\n * screens, each at an address under /workspaces. This is what such an address's hash opens. A conversation stays\n * #/c/<channelId> (the published address); the rest are the workspace's own screens and dialogs.\n */\nexport type WorkspaceLocation =\n  | { kind: \"conversation\"; channelId: string }\n  | { kind: \"members\" | \"activity\" | \"inbox\" | \"settings\" | \"account\" | \"new-channel\" | \"new-message\" | \"invite\" | \"canvas\" }\n  | { kind: \"search\"; q: string }\n  | null;\n\nconst SCREENS = [\"members\", \"activity\", \"inbox\", \"settings\", \"account\", \"new-channel\", \"new-message\", \"invite\", \"canvas\"] as const;\n\nexport function workspaceLocation(hash: string): WorkspaceLocation {\n  const channelId = channelFromHash(hash);\n  if (channelId) return { kind: \"conversation\", channelId };\n  const screen = /^#\\/([a-z-]+)$/.exec(hash)?.[1];\n  if (screen && (SCREENS as readonly string[]).includes(screen)) return { kind: screen as (typeof SCREENS)[number] };\n  const search = /^#\\/search\\/(.+)$/.exec(hash)?.[1];\n  if (search) {\n    try {\n      const q = decodeURIComponent(search).trim();\n      if (q && q.length <= 200) return { kind: \"search\", q };\n    } catch {\n      return null;\n    }\n  }\n  return null;\n}\n\n/** The Hub address of a workspace location. */\nexport function workspaceHref(where: NonNullable<WorkspaceLocation>): string {\n  if (where.kind === \"conversation\") return `/workspaces${conversationHash(where.channelId)}`;\n  if (where.kind === \"search\") return `/workspaces#/search/${encodeURIComponent(where.q)}`;\n  return `/workspaces#/${where.kind}`;\n}\n"],
]);
edit("src/styles.css", [
  ["  .app.with-panel { grid-template-columns: 260px 1fr 380px; grid-template-areas: \"top top top\" \"side main panel\"; }\n  .topbar { grid-area: top; display: flex; align-items: center; gap: 14px; padding: 0 12px; background: color-mix(in srgb, var(--side) 92%, black); color: var(--side-ink); }\n", "  .app.with-panel { grid-template-columns: 260px 1fr 380px; grid-template-areas: \"top top top\" \"side main panel\"; }\n  /* Inside Hub: Hub's sidebar and bar replace the workspace's own (Workspace.tsx: embedded). */\n  .app.embedded { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); grid-template-areas: \"main\"; }\n  .app.embedded.with-panel { grid-template-columns: minmax(0, 1fr) 380px; grid-template-areas: \"main panel\"; }\n  .topbar { grid-area: top; display: flex; align-items: center; gap: 14px; padding: 0 12px; background: color-mix(in srgb, var(--side) 92%, black); color: var(--side-ink); }\n"],
  ["    .sidebar, .main, .panel { grid-area: content; }\n    .app.pane-nav .main, .app.pane-nav .panel, .app.pane-chat .sidebar, .app.pane-chat .panel, .app.pane-panel .sidebar, .app.pane-panel .main { display: none; }\n", "    .sidebar, .main, .panel { grid-area: content; }\n    .app.embedded, .app.embedded.with-panel { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr); grid-template-areas: \"content\"; }\n    .app.pane-nav .main, .app.pane-nav .panel, .app.pane-chat .sidebar, .app.pane-chat .panel, .app.pane-panel .sidebar, .app.pane-panel .main { display: none; }\n"],
]);
console.log("multiplayer adapted");
