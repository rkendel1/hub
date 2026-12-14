# Boundry Hub

One application for your work: your day, tasks and assistant (My Work), team workspaces with channels and direct
messages (Workspaces), meetings, and shared canvases (Canvas), behind one
sign-in, one session and one navigation. Built with FeltKit. Each module keeps its own rules: every function checks
the signed-in person's permission for that module, and the shell only arranges what the functions return.

- [Architecture and decisions](docs/ARCHITECTURE.md)
- [Migration: what moved, how, and what has not](docs/MIGRATION.md)
- [Deploying and rolling back](docs/DEPLOY.md)
- [Running locally](docs/LOCAL.md)

```bash
npm ci && npm run dev
```

Tests: `npm test` (Hub's own tests, then every module's suite), `npm run typecheck`, `npm run test:e2e` (browser,
against a running `npm run dev`).
