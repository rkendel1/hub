# Boundry Hub: architecture

Hub is one place to do your work across the Boundry products. It is **not** a dashboard of links and it embeds no
product. Each page is assembled from the products, **as you**, through the capabilities each product declares. Each
product keeps its own data, identity, permissions and evidence.

```
             browser (one person)
  ┌──────────────────────────────────────────────┐
  │  Hub page (hub origin)                        │
  │    ├─ GET  /api/query/config:get  → Hub       │  where the products are (deployment config)
  │    ├─ GET  <product>/api/session            ─┼─▶ product: who you are there + CSRF token
  │    └─ POST <product>/api/capability/<name>  ─┼─▶ product: runs it with YOUR session and roles
  │  cookies: each product's own HttpOnly session │  Hub never sees or stores them
  └──────────────────────────────────────────────┘
```

## Ownership

| Concern | Authority | What Hub does |
|---|---|---|
| Identity and sign-in | Each product (its single sign-on) | Opens the product's own sign-in; then asks the product who you are |
| Permissions | Each product, on every call | Nothing: it shows the product's answer, including refusals |
| Records (tasks, meetings, commitments, decisions…) | The product that owns them | Reads and changes them only through declared capabilities |
| Evidence and audit | The product (its action log, records, revisions) | Shows what the product returns; adds no record of its own |
| Contracts | AppPort (each product's declared capabilities) | Calls capabilities by name; no private function or database |
| Product addresses | Hub's deployment configuration | Validated exact origins; never taken from a request |

Hub stores nothing about anyone. Its server serves the page and one public query (the configured product origins).
FeltKit requires one declared collection; Hub's is never written to.

## Decisions

### D1. Hub has no identity of its own
Hub has no accounts, sessions, roles or tokens. "Signed in" in Hub means signed in to each product, as that product
knows you. **Why:** a Hub account would be one more identity to keep consistent, and Hub would become a place where
permission could be inferred. The products already have single sign-on; using it keeps them authoritative.
**Consequence:** Hub can show that you are signed in to two products as different people. It shows each product's
own answer and never merges them. Signing out happens in each product (Hub cannot end another product's session).

### D2. The browser calls products directly, as the person (trusted first-party origins)
FeltKit products refuse cross-site requests by design. Hub needs a narrow, explicit exception: a product's operator
names Hub's exact origin in `FELTKIT_TRUSTED_ORIGINS`, and that product then answers **only** `GET /api/session` and
`POST /api/capability/<name>` from Hub with credentialed CORS. The person's own cookie, the product's CSRF token and
every role and capability rule still apply. Sign-in, sign-out, functions, AppPort and every other route stay
same-origin. Exact origins only, HTTPS in production; an invalid entry stops the product at start.

This is a FeltKit change (branch `claude/hub-trusted-origins` in FeltKit, with tests). Until a FeltKit release carries
it and a product is upgraded and configured, Hub shows that product as "not reachable from Hub" and changes nothing.

Alternatives rejected:
- **Hub server calling products with an application credential.** The product would see Hub, not the person: its
  permissions would no longer be the person's. Rejected outright.
- **A proxy or path-mounting products under Hub's origin.** It weakens each product's cookie isolation (`__Host-`
  cookies of every product on one origin) and makes Hub a party to every session.
- **Hub holding per-person tokens for each product.** Hub would become a credential store.
- **Shared identity and delegated cross-product authorization through AuthBoundry.** The right long-term model for
  agent and server-side work; designed, not implemented. D2 does not block it: when it exists, Hub can use it for
  work that is not in the person's browser.

Same-site requirement: product session cookies are `SameSite=Lax`, so Hub must be on the same registrable domain as
the products (for example `hub.boundry.company` beside `*.workspace.boundry.company`).

Risk accepted and stated: script injected into Hub's page could act as the person in every product that trusts Hub,
within that person's permissions. Mitigations: Hub renders product text as text only (React escaping, no HTML from
products), ships no third-party script, and each product can withdraw trust by removing Hub's origin.

### D3. Capabilities only
Hub calls only capabilities the products declare in their AppPort manifests, never their internal functions.
**Why:** capabilities are the published, versioned contract; functions are a product's private UI plumbing. It also
limits what Hub's origin can reach. **Consequence:** where a product's person-facing feature has no capability (for
example Org EVE approvals), Hub says so and leaves it in the product. The fix is a capability in that product, not a
wider door.

### D4. Outcomes are never overstated
Every call is classified from the product's answer: done (the product's own success), signed out, forbidden, not
found, conflict, invalid, rate limited, unavailable, unreachable, or **unknown**. A change that gets no clear answer
(network loss, a 5xx, a 2xx without the success marker) is "Not confirmed", never "done" or "failed", and Hub
re-reads so the page shows what actually happened. A CSRF refusal means nothing ran, so Hub retries it once with a
fresh token. No other change is retried.

### D5. AppBoundry is not integrated yet
AppBoundry (applications: catalog, access, distribution, hosting, lifecycle) has its own accounts on its own site.
Hub cannot act there as the person without a shared identity, so the Applications page says so and links to
AppBoundry as a separate product. Its distribution, access and lifecycle guarantees are untouched by Hub.

### D6. Current stack
FeltKit app, Vite, React 19, TypeScript, stack-ui 0.12 (Shell and components, conformance-checked). No new
framework, no Hub database, no new service.

## What runs where

| Piece | File | Notes |
|---|---|---|
| Hub server | `feltkit/app.ts`, `feltkit/config.ts` | No accounts; one public query |
| Product catalog and origin rules | `shared/products.ts` | Same rules as FeltKit's trusted origins |
| Outcome classification | `shared/outcome.ts` | Unit-tested |
| Product client | `src/client.ts` | Two routes, `credentials: "include"`, no logging |
| Session state, sign-in, calls | `src/hub.tsx` | Re-checks on tab focus; never stores sessions |
| Pages | `src/pages/*.tsx` | Each block labelled with the product it came from |

## Configuration

| Variable | Where | Meaning |
|---|---|---|
| `HUB_ORIGIN_MYWORK`, `_MEETINGS`, `_CANVAS`, `_TEAMS`, `_EVE`, `_APPBOUNDRY` | Hub | Each product's exact origin. Unset: "not available in Hub". |
| `FELTKIT_TRUSTED_ORIGINS` | each FeltKit product | Hub's exact origin (e.g. `https://hub.boundry.company`). Unset: Hub is refused. |
