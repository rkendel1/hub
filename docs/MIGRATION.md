# Migration into one application

What each Boundry product did, where it is in Hub now, and how it was verified. Source commits are in each module's
`SOURCE.json`; the import is reproducible (`scripts/port-module.mjs`, then `scripts/adapt-<module>.sh`, or
`scripts/adapt-multiplayer.mjs` for Workspaces).

| Module | Source | Imported | Functions | Collections |
| --- | --- | --- | --- | --- |
| `mywork` | personalOS `2541008` | 32 function files | 128 | 20 |
| `meetings` | meetings `97b7e68` | 20 function files | 68 | 13 |
| `canvas` | collab-space `81ce34c` | 20 function files | 109 | 20 |
| `multiplayer` (Workspaces) | multiplayer `7ef8f8d` | 12 function files | 41 | 10 (+8 of EVE Foundry, unused) |

## Classifications

- **Native, tested**: in Hub, with the module's own tests passing inside Hub and a browser check where noted.
- **Native, incompletely tested**: in Hub, functions tested, screen not covered by a browser check.
- **Native over a service**: in Hub; the work is done by an external service (model provider, Google, Resolver,
  AuthBoundry, EVE) through the module's integration.
- **Partially migrated**, **Not migrated**, **Specialized surface** (in Hub, deliberately outside the shell).

## Feature matrix

| Area | Feature | Status | Evidence |
| --- | --- | --- | --- |
| My Work | Today briefing, inbox | Native, tested | module suite; e2e "Today" |
| My Work | Tasks, reminders, recurrence | Native, tested | module suite; e2e "Tasks" |
| My Work | Ask (assistant conversations, streaming turn) | Native over a service (model) | module suite (stub provider); e2e "Ask"; real-provider tests need a key |
| My Work | Approvals and action log with evidence | Native, tested | module suite; e2e "Approvals" |
| My Work | Memory, Projects, Files, Research | Native, incompletely tested | module suites; no browser check |
| My Work | Email and calendar connections, outbox | Native over a service (Google) | module suite |
| My Work | Delegation to connected agents, agent work | Native over a service (AuthBoundry, EVE) | module suites |
| My Work | Identity links, connected surfaces, X | Native over a service (Resolver) | module suites |
| My Work | Browser extension, iOS share | Partially migrated | code imported; the extension is not built from Hub; the iOS app calls the old function names |
| Meetings | Meetings list, create, invite, open by id | Native, tested | module suite; e2e "Meetings" |
| Meetings | Call: media, signaling, captions, recording, OCR | Specialized surface | functions tested in module suite; media not exercised in a browser here |
| Meetings | Recap, action items, decisions, summaries, search | Native, tested | module suite |
| Meetings | Organization agents, settings, retention sweep, scribe/assistant/janitor | Native, incompletely tested | module suites; settings screen not browser-checked |
| Meetings | EVE as a participant | Native over a service (EVE) | module suite with a stand-in EVE |
| Canvas | Workspaces, canvases, objects, presence, cursors | Native, incompletely tested | module suite; e2e opens list and workspace |
| Canvas | Sharing, invitations, access requests | Native, tested | module suite |
| Canvas | Sessions, decisions, commitments, continuity | Native, tested | module suite; e2e status change as the person |
| Canvas | Packages, export/import, discovery and REST | Native, tested | module suite |
| Canvas | Promotion of meeting records | Partially migrated | still reads through the capabilities binding; an in-process read is possible now and not yet done |
| Canvas | Slack, Jira | Native over a service | not exercised live |
| Workspaces (Multiplayer) | Workspaces (FeltKit tenants): create, switch, members, roles, invitations | Native, tested | module suite; `tests/workspaces.test.ts`; e2e "Workspaces" |
| Workspaces (Multiplayer) | Channels, direct messages, groups, threads, reactions, search, files, presence, typing | Native, tested | module suite (functional, security, membership lifecycle, policies); e2e opens a conversation |
| Workspaces (Multiplayer) | The room agent (@assistant), project plans | Native over a service (model) | module suite with a stand-in model |
| Workspaces (Multiplayer) | @personalos (a person's PersonalOS asked from a conversation) | Native over a service (PersonalOS) | module suite with a stand-in PersonalOS; dormant until configured |
| Workspaces (Multiplayer) | Declarative conversation policies (moderators, topics) | Native, tested | module suite (policy acceptance) |
| Workspaces (Multiplayer) | An agent acting for a person under an AuthBoundry delegation | Not migrated | Hub has one AuthBoundry application (My Work's); Multiplayer had no screen for granting it; without it the agent is refused |
| Workspaces (Multiplayer) | EVE Foundry, the machine fleet, deploys | Not migrated | they need EVE's runtime and native machine binaries Hub does not ship; their code paths stay dormant |
| Workspaces (Multiplayer) | Its own sign-in, shell, theme, Workplace link, operator Studio link | Superseded | Hub's sign-in, shell and navigation; operators use FeltKit's console |
| Workspaces (Multiplayer) | Its own sidebar and top bar (workspace switcher, channels, direct messages, members, activity, search, account) | Superseded, tested | the same entries in Hub's one sidebar and bar, each an address; e2e "one sidebar" |
| Workplace | navigation between products | Superseded | Hub's navigation; nothing to port |
| EVE | orchestration | Platform authority | used, not migrated (layer C) |
| AppBoundry | applications lifecycle for a person | Not migrated | person-level operations need AppBoundry's own session; organization-level operations would need a deploy credential and are not built |
| Platform admin | models, credentials, keys, jobs | Retained | FeltKit Studio, for operators |

## Cross-module workflows

| Workflow | Status | Evidence |
| --- | --- | --- |
| Meeting action item → your task (with provenance, idempotent) | Native, tested | `tests/workflows.test.ts`; e2e "workflow" |
| A workspace's shared canvas: one Canvas canvas per workspace, for its people through their live membership | Native, tested | `tests/workspaces.test.ts`; e2e "workspace canvas" |
| Start a meeting from a conversation: its people invited, announced in it, reused while open | Native, tested | `tests/workspaces.test.ts`; e2e "Start meeting" |
| Your commitments and action items on one page | Native, tested | e2e "Today" |
| Commitment from organization work into My Work | Not built | |
| Ask about a meeting, then an authorized follow-up | Not built | |
| Connect a source and use it in Knowledge | Not built | |
| One approvals inbox across modules | Partially migrated | My Work's approvals only |
| Application lifecycle | Not migrated | see AppBoundry above |

## Contract changes

| Change | Who is affected | Handling |
| --- | --- | --- |
| Function names gain the module prefix (`invocations:submit` → `mywork_invocations:submit`) | clients that call functions by name (the iOS share app) | update the client, or add aliases before cutover |
| My Work's `actions.list` capability → `assistant.actions.list` | agents that read the assistant's action log | announce; Meetings' `actions.list` is unchanged |
| Capabilities are served from Hub's origin | agents configured with a product's address | re-point at cutover |
| AuthBoundry application id | existing delegations to My Work | production sets `AUTHBOUNDRY_APPLICATION` to the existing application id, so delegations keep applying |
| Durable keys renamed with the module prefix (action-log sequence, research task keys, outbox idempotency keys) | migrated data | rewritten by the migration (below) |
| Agent identity token issuer | agents verifying it | unchanged (`personalos`, configured) |
| Workspace roles are `workspace-owner`, `-admin`, `-member`, `-guest`, `-agent` (were `owner`, `admin`, `member`, `guest`, `agent`) | existing memberships and open invitations | memberships are rewritten by the migration; open invitations are re-sent |
| Multiplayer's room agent is `multiplayer-assistant` (agent and principal); its @assistant handle is unchanged | the room agent's memberships and requests | rewritten by the migration |
| Multiplayer's account roles `person` and `operator` are Hub's `member` and `admin` | accounts | by the people mapping below |
| Multiplayer's policy ids gain `multiplayer.`; policies name its collections with the prefix (`multiplayer_channels`) | managed policy versions | rewrite and re-activate after the migration |

## Data and identity

Each product today has its own store and its own accounts. Hub has one store and one set of accounts.

1. **People.** With single sign-on, a person's Hub account and each product account carry the same provider subject.
   The migration builds, per product, `old principal id → Hub principal id` by that subject; a product account with no
   SSO subject is listed for a person to decide, never matched by e-mail.
2. **Records.** Each product's collections are exported, principal ids rewritten through the mapping, collection names
   and durable keys renamed as above, and imported into the module's collections. Record ids are kept, so references
   between records survive.
3. **Evidence and provenance.** Action logs, audit trails and their evidence move with the records, unchanged except
   for the principal mapping. Each migrated record keeps its source product and commit in the migration report.
4. **Order.** Products are made read-only, exported, migrated, verified by counts and spot reads per collection, then
   Hub is opened. No dual writes.
5. **Rollback.** Until Hub is opened the products are untouched and remain authoritative. After opening, rolling back
   means returning to the products as they were frozen; work done in Hub after that point would need a reverse export,
   so the window between opening Hub and declaring it authoritative should be short and announced.

The migration tool itself is not written yet; this is the plan it implements.
