# Capability inventory and Hub disposition

What each product owns, the contract Hub uses, and what Hub does with it today. "Capability" means a name the
product declares in its AppPort manifest. Status words:

- **In Hub, tested**: Hub performs the real operation through the product, covered by the end-to-end suite.
- **In Hub, not fully validated**: wired to the real capability; not yet exercised end to end.
- **Product only**: the product has it, but it has no capability Hub may call. Hub says so on the page.
- **Not in Hub yet**: Hub cannot act as the person there (see Architecture D5).

| Area | Owner | Operation | Contract | Hub status |
|---|---|---|---|---|
| Identity | each product | who am I, sign-in, sign-out | `GET /api/session`; product sign-in | In Hub, tested (sign-in opens the product; sign-out happens in the product and Hub reflects it) |
| Tasks | My Work | list, add, complete, reopen | `tasks.list`, `tasks.create`, `tasks.complete`, `tasks.reopen` | In Hub, tested (list, add, complete); reopen not fully validated |
| Briefing | My Work | today's briefing | `briefing.today` | In Hub, tested |
| Assistant | My Work | ask, read the conversation | `assistant.send`, `conversations.messages` | In Hub, tested |
| Knowledge | My Work | memory, projects, documents | `memory.list`, `projects.list`, `documents.list` | In Hub, not fully validated (read only) |
| Activity log | My Work | actions taken for you | `actions.list` | In Hub, tested (a Hub change appears in it) |
| Approvals | My Work | approve or reject a proposed action | functions only | Product only |
| Connected accounts | My Work | accounts and grants | functions only | Product only |
| Meetings | Meetings | your meetings | `meetings.list` | In Hub, tested |
| Action items | Meetings | yours, mark done | `actions.list`, `actions.update` | In Hub, tested |
| Decisions | Meetings | read, confirm a proposed decision | `decisions.list`, `decisions.confirm` | Read tested; confirm not fully validated |
| Commitments | Canvas | assigned to you, change status | `commitment.assignedtome`, `commitment.status` (with revision) | In Hub, tested (including a stale-revision conflict) |
| Cross-product | Canvas + My Work, Meetings + My Work | track a commitment or action item as a task | the two products' capabilities above; no copy of the source record | In Hub, tested |
| Workspaces | Canvas | list workspaces | functions only | Product only |
| Conversations | Teams | channels, inbox | functions only (only posting is a capability) | Product only |
| Org EVE work | EVE | work in progress | `eve.work.list` | In Hub, not fully validated (EVE not run locally) |
| Org EVE apps | EVE | connected applications | `eve.apps.catalog` | In Hub, not fully validated |
| Org EVE ask, approvals, policies, knowledge | EVE | | functions or service APIs only | Product only |
| Applications | AppBoundry | catalog, access, distribution, hosting | its own site and accounts | Not in Hub yet (labelled link to the separate product) |

Hub declares no capability of its own and adds none to any product.

## Gaps to close in the products (not in Hub)

Each is a capability declaration in the owning product, with that product's own roles and tests. Hub then adds a
block that calls it. None is started here.

1. My Work: approvals (`actions.approve`/`reject`) and connected accounts (read).
2. Canvas: workspaces you can open (read).
3. Teams: your channels and inbox (read).
4. Org EVE: ask, approvals and knowledge, for a person in an organization.
5. AppBoundry: needs a shared identity with the workspace products first.
