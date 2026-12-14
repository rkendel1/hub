# Deploying Hub

Not deployed. This is the plan; each step needs the owner's go-ahead.

## Preconditions
- A FeltKit release containing trusted first-party origins, and each product Hub should reach upgraded to it.
- Hub on the same site as the products: `https://hub.boundry.company` beside the products under
  `*.workspace.boundry.company`. The name exists in DNS (DNS only, no proxy).

## Hub
- Build: `npm ci && npm run build`; run: `npm start` (FeltKit server, serves the page and `config:get`).
- Environment: `HUB_ORIGIN_MYWORK`, `HUB_ORIGIN_MEETINGS`, `HUB_ORIGIN_CANVAS`, `HUB_ORIGIN_TEAMS`, `HUB_ORIGIN_EVE`,
  `HUB_ORIGIN_APPBOUNDRY`: exact `https://` origins. A malformed value is shown as "not configured correctly",
  never used.
- Hub holds no secret and no data. It needs FeltKit's normal storage only because FeltKit requires it; nothing is
  written.
- Behind the same reverse proxy as the products, with TLS for `hub.boundry.company`.

## Each product
- `FELTKIT_TRUSTED_ORIGINS=https://hub.boundry.company`. An invalid value stops the product at start, so check
  the deploy log.
- Nothing else changes: sign-in, roles, capabilities, data.

## Verify after deploy
- From `https://hub.boundry.company`, the product's `/api/session` answers with
  `Access-Control-Allow-Origin: https://hub.boundry.company`; from any other origin, without it.
- Run `npm run test:e2e` against a staging stack with seeded people (it signs in through development sign-in, so
  it is not for production).

## Rollback
- Product: remove `FELTKIT_TRUSTED_ORIGINS` and restart. Hub shows it as not reachable.
- Hub: stop it. Products and Workplace are unaffected.
