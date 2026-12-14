# Migration from Workplace to Hub

Workplace is today's entry point: it links to each product and remembers where you were. Hub does the work in
place. Nothing is removed from any product, and no product URL changes.

## Matrix

| Workplace today | Hub | Product URL |
|---|---|---|
| Home: product tiles and recent work | Today (`/`): live briefing, meetings, commitments, action items | unchanged |
| Open My Work | Work, Ask, Knowledge blocks | unchanged; still opens directly |
| Open Meetings | Today and Work blocks; joining a call stays in Meetings | unchanged (`/meetings/<id>`) |
| Open Canvas | Work: commitments; the canvas itself stays in Canvas | unchanged |
| Open Teams | Not yet (product only) | unchanged |
| Continue where you left off | Not in Hub; each product keeps its own | unchanged |
| Return links (`/return/<product>`) | Not in Hub | Workplace keeps serving them until cut-over |

## Cut-over (each step reversible)

1. Release FeltKit with trusted first-party origins.
2. Upgrade one product at a time and set `FELTKIT_TRUSTED_ORIGINS=https://hub.boundry.company`. With the variable
   unset the product behaves exactly as before.
3. Deploy Hub (see DEPLOY.md). Workplace stays as it is.
4. Link Hub from Workplace; collect use.
5. When Hub covers what Workplace does, point the Workplace entry at Hub and keep Workplace's return routes until
   no product sends people there.

Rollback at any step: unset `FELTKIT_TRUSTED_ORIGINS` in a product (Hub then reports it as not reachable), or stop
Hub. No data migrates in either direction, so there is nothing to roll back in data.
