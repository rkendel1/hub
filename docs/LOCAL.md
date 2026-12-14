# Running Hub locally

Cookies are shared per site, so use `*.boundry.localhost` names for everything (add them to `/etc/hosts` if your
resolver does not map `*.localhost`).

1. Run each product (FeltKit with trusted origins) with
   `FELTKIT_TRUSTED_ORIGINS=http://hub.boundry.localhost:4100`, for example Canvas on
   `canvas.boundry.localhost:4101`, Meetings on `:4102`, My Work on `:4103`.
2. Run Hub:
   ```bash
   HUB_ORIGIN_CANVAS=http://canvas.boundry.localhost:4101 HUB_ORIGIN_MEETINGS=http://meetings.boundry.localhost:4102 HUB_ORIGIN_MYWORK=http://mywork.boundry.localhost:4103 npm run dev -- --port 4100
   ```
3. Open `http://hub.boundry.localhost:4100`.

Tests:
- `npm test`: unit (local).
- `npm run test:e2e`: integration against the running products (`HUB`, `CANVAS`, `MEETINGS`, `MYWORK` give the
  addresses; `MYWORK` optional). It seeds people and records through each product's own API.
- `npm run check:stack-ui`: design-system conformance of the rendered pages.
