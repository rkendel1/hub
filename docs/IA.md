# Information architecture

Organized by what a person is doing, not by product. Every block names the product its data came from.

| Page | Path | Purpose | Sources |
|---|---|---|---|
| Today | `/` | What needs you now; which products you are signed in to | My Work briefing; Meetings meetings and action items; Canvas commitments |
| Ask | `/ask` | Ask your assistant | My Work assistant (Org EVE: product only) |
| Work | `/work` | Tasks, commitments and action items, changed in place; track any of them as a task | My Work, Canvas, Meetings |
| Applications | `/applications` | Applications your organization uses | AppBoundry (not in Hub yet) |
| Connections | `/connections` | Product sign-in, organization connected applications | Each product's session; Org EVE catalog |
| Knowledge | `/knowledge` | Memory, projects, documents | My Work |
| Governance | `/governance` | Decisions, what was done for you, organization work | Meetings decisions; My Work activity log; Org EVE work |
| Settings | `/settings` | Per product: who you are there, which organization, address | Each product's session |

Rules:
- Every state is shown as the product reported it: signed out, refused, not reachable, not confirmed, conflict.
- No page shows an empty list in place of "could not read".
- A feature with no capability is named on its page as staying in the product, with the reason.
- Narrow screens: the navigation folds into a menu (stack-ui Shell).
