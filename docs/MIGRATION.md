# Migration into one application

What each Boundry product did, where it is in Hub now, and how it was verified. Source commits are in each module's
`SOURCE.json`; the import is reproducible (`scripts/port-module.mjs`, then `scripts/adapt-<module>.sh`).

| Module | Source | Imported | Functions | Collections |
| --- | --- | --- | --- | --- |
| `mywork` | personalOS `2541008` | 32 function files | 128 | 20 |
| `meetings` | meetings `97b7e68` | 20 function files | 68 | 13 |
| `canvas` | collab-space `81ce34c` | 20 function files | 109 | 20 |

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
| Teams (Multiplayer) | rooms, workspaces, fleet, deployer | Not migrated | its global authorization hook refuses every non-Teams function, and it needs native binaries; it keeps running as it is |
| Workplace | navigation between products | Superseded | Hub's navigation; nothing to port |
| EVE | orchestration | Platform authority | used, not migrated (layer C) |
| AppBoundry | applications lifecycle for a person | Not migrated | person-level operations need AppBoundry's own session; organization-level operations would need a deploy credential and are not built |
| Platform admin | models, credentials, keys, jobs | Retained | FeltKit Studio, for operators |

## Cross-module workflows

| Workflow | Status | Evidence |
| --- | --- | --- |
| Meeting action item → your task (with provenance, idempotent) | Native, tested | `tests/workflows.test.ts`; e2e "workflow" |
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
