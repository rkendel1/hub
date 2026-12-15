# Deploying

Target: `https://hub.boundry.company`. Nothing is deployed until it is explicitly authorized.

## One application

`npm ci && npm run build && npm start` (FeltKit production mode, HTTPS in front). Configuration by environment:

| Setting | Purpose |
| --- | --- |
| `SSO_ISSUER`, `SSO_CLIENT_ID`, `SSO_NAME` and the `sso-client-secret` credential | the organization's single sign-on, the only way in |
| `AUTHBOUNDRY_URL`, `AUTHBOUNDRY_APPLICATION` and the `credential-ref:authboundry-check` credential | delegated authority for My Work (keep the existing application id) |
| model reference (`ref://prod/personalos/model`) | the assistant's model, changeable without a redeploy |
| integrations' credentials (Google, Resolver, Slack, Jira, EVE) | per module, as before |
| web search for research: `WEBSEARCH_URL` + credential `websearch` (Brave), `OPENAISEARCH_URL` + `openaisearch`, or `APPPORT_SEARCH_URL` + `appportsearch` (an AppPort Search service; its key needs `search.read`, and `search.web` for web results) | the first one configured is used; none configured, research says so |

## Before opening

1. `npm run typecheck`, `npm test` (Hub and every module), `npm run test:e2e` against a production-mode instance.
2. Data migration rehearsal on a copy (docs/MIGRATION.md), with counts per collection.
3. Load: the busiest module paths (meeting join and signaling, workspace object updates, the assistant's turn) under
   expected concurrency on the target host size.
4. Security: sign-in only through SSO; a member of another organization's deployment has nothing here; the
   permission tests pass; no secret in logs.

## Rollback

Hub is one artifact: roll back to the previous build. Before the data cutover, the products are untouched and remain
the authority; after it, see the rollback note in docs/MIGRATION.md.
