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
