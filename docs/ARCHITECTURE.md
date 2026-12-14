# Architecture

Hub is one FeltKit application. It is not a portal: there are no product sign-ins, no cross-origin calls, no embeds
and no links out to the products for work that Hub does.

## Layers

| Layer | What | Where |
| --- | --- | --- |
| A. The application | sign-in and session, navigation and shell, Today, cross-module workflows, notifications | `src/`, `feltkit/app.ts`, `feltkit/workflows.ts` |
| B. Domain modules | My Work, Workspaces (Multiplayer), Meetings, Canvas: their functions, collections, rules and screens | `modules/<module>/` (`server/`, `src/`, `shared/`, `tests/`) |
| C. Platform authorities | FeltKit (framework), FeltDB (storage), AppPort (contracts), AuthBoundry (delegated authority), AppBoundry (hosting), EVE (orchestration), Sentinel (security verification) | used through their published packages and contracts; not copied, not duplicated |

## Decisions

### 1. One application, modules ported into it

FeltKit loads one application per deployment and has no mechanism to mount another application inside it. The
products' domain code is therefore imported into Hub as modules by a reproducible tool (`scripts/port-module.mjs`),
followed by recorded hand adaptations (`scripts/adapt-<module>.sh`). Each module's `SOURCE.json` names the source
repository, commit and every file. From the import on, Hub owns that code; the products are frozen, not deleted,
until their functionality is verified here and their data migrated (see [MIGRATION.md](MIGRATION.md)).

### 2. Names are namespaced per module

One application means one namespace for functions, collections, permissions and capabilities. The port tool renames:

- functions `tasks:list` → `mywork_tasks:list` (and `api.tasks` → `api.mywork_tasks`);
- collections `tasks` → `mywork_tasks`;
- the module's own permissions `tasks.write` → `mywork.tasks.write`, where declared (`access`, `send`, `receive`) and
  where code checks them by name (`ctx.auth.has`, `session.permissions.includes`). FeltKit's built-in permissions
  (`files.*`, `jobs.*`, `notifications.*`, ...) are shared by the application and keep their names.

A test (`tests/permissions.test.ts`) fails if any module function is guarded by another module's permission, and checks
that a role for one module does not open another.

Capability names (AppPort) stay as the products published them, since external agents call them. Where two modules
published the same name, the one that is a cross-product contract keeps it: Meetings' `actions.list` stays, My Work's
assistant action log becomes `assistant.actions.list`.

### 3. One identity, one session, one organization

FeltKit accounts with the organization's single sign-on (OIDC, configured by environment) are the only way in, in
production. A deployment serves one organization. A person's principal id is their FeltKit account id; every module
records it (as host, assignee, owner, author). Roles are Hub's: `member` (every person: the union of each module's
member permissions), `admin`, `viewer`, and the agent and service roles each module needs, each scoped to its module.

### 4. Permissions are decided by the module that owns the record

The UI never decides. A screen shows what a module's query returns; a button calls a module's mutation, which checks.
Hub's own workflows (`feltkit/workflows.ts`) require every touched module's permission and apply each module's own
rule with that module's own code. Delegated work by agents keeps going through AuthBoundry (`authority` in
`feltkit/app.ts`), executor `agent:personalos`, so existing delegations and their evidence keep their meaning.

Workspaces are FeltKit tenants. In a session working in a workspace, FeltKit gives the person that workspace's role
(`workspace-owner` … `workspace-guest`, `workspace-agent`) beside their account roles, resolved from the live membership
on every call; collections of the Workspaces module are scoped to the workspace, and no other module's data is.
Multiplayer's conversation policy is FeltKit's `authorize` hook, applied to what is Multiplayer's only (its functions,
its typing events, its agents' runs, its PersonalOS integration); every other module authorizes inside its functions.
A workspace's Canvas board is reached through one grant whose holder is "the people of this workspace", honoured only
when the workflow issued it and only while the caller's session works in that workspace as a person, so removal from
the workspace removes the board at once, with nothing to clean up.

### 5. Data: one store per deployment, one owner per collection

Each collection belongs to exactly one module. A workflow that joins records of two modules does not copy either; it
records the link (`workflows_links`: source module/collection/id, target module/collection/id, owner, time), which is
both provenance and idempotency. Evidence keeps each module's vocabulary (My Work's action log names `tasks/<id>`).

### 6. Specialized surfaces

A meeting call (`/m/<code>`) takes the whole window: same application, same session, no shell around the video.
A workspace (`/w/<ref>`) opens inside the shell and may be public: the workspace decides what a signed-out visitor sees.

## Addresses

`/` Today · `/ask[/<conversation>]` · `/tasks` · `/workspaces[#/c/<conversation>]` · `/meetings`, `/meetings/<id>`, `/m/<code>[/recap[/<n>]]` ·
`/canvas`, `/w/<ref>/...`, `/invite` · `/approvals` · `/memory` · `/research` · `/projects` · `/files` · `/settings`.
Old in-app links of My Work (`#/chat/<id>`, `#/tasks`, ...) land on the same screen. The workspace discovery and
REST routes (`/.well-known/collab-space`, `/w/<ref>.json`, `/v1/`) are served by the module's component. A
workspace invitation link (`#feltkit-invitation=…`) opens FeltKit's own acceptance screen; the token stays in memory.

## What Hub does not do

It does not hold anyone's credentials for other services, call the products' deployments, or trust other origins.
The earlier federated design (Hub calling each product's session from the browser) is kept only as a reference branch.
