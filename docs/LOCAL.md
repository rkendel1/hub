# Running locally

```bash
npm ci
npm ci --prefix tests/resolver
npm run dev
```

`feltkit dev` serves the application on one origin with development users (Ada is a member and an admin; Lin, Grace
and Alan are members; the guest is read-only). Development signs in as the first user on load.

Re-importing a module from its source (only when deliberately updating the import):

```bash
PORT_REPOSITORY=rkendel1/meetings node scripts/port-module.mjs meetings <checkout> <commit>
```

```bash
./scripts/adapt-meetings.sh
```

## One FeltDB runtime

Hub depends on `@feltdb/core` directly, at the version FeltKit uses, so the application and FeltKit share one copy.
`feltkit dev` still warns about a second copy under `@authboundry/core`: AuthBoundry's published package pins its own
FeltDB (0.22.0) for its local authority. That copy is AuthBoundry's own and does not hold Hub's data; the warning goes
away when an AuthBoundry release shares the application's FeltDB.
