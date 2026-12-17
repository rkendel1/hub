#!/usr/bin/env bash
# Hand adaptations of the My Work module after scripts/port-module.mjs (recorded so the import stays reproducible).
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - <<'PY'
import re
p = "modules/mywork/server/app.ts"; t = open(p).read()
start = t.index("const OWNER = [")
end = t.index("\n", t.index("const XADAPTER = ["))
lists = t[start:end + 1]
t = t[:start] + t[end + 1:]
open(p, "w").write(t)
header = "/**\n * My Work's role lists as the product wrote them (personalOS feltkit/app.ts). Hub's feltkit/app.ts grants them, with\n * the module's own permissions moved under \"mywork.\" (feltkit/_modules.ts scoped()). No imports: Hub's application\n * definition reads this before any collection exists.\n */\n"
open("modules/mywork/server/_roles.ts", "w").write(header + lists.replace("const OWNER", "export const OWNER").replace("const BRIDGE", "export const BRIDGE").replace("const XADAPTER", "export const XADAPTER"))
PY
# The product's own AppPort/ui/1 publication case does not apply inside Hub (Hub is the navigation, and the module
# has no package.json of its own); the access cases in the same file stay.
python3 - <<'PY2'
p = "modules/mywork/tests/navigation.test.ts"; t = open(p).read()
start = t.index('test("navigation: a valid AppPort/ui/1 document')
end = t.index('test("navigation: the return link')
open(p, "w").write(t[:start] + t[end:])
PY2
# FeltKit 0.6.6's assert typing: the turn's `reason` is optional (the message argument must be a string).
sed -i 's/assert.equal(out.mode, "model", out.reason);/assert.equal(out.mode, "model", out.reason ?? "");/' modules/mywork/tests/real-provider.test.ts
# Capability names are one namespace per app. Meetings' "actions.list" (meeting action items) is a published
# cross-product contract and keeps its name; My Work's assistant action log becomes "assistant.actions.list".
sed -i 's/capability: { name: "actions.list", description: "The action log/capability: { name: "assistant.actions.list", description: "The action log/' modules/mywork/server/actions.ts
# A permission check computed from a tool's name (not a literal the port tool can see): the tool's permission is My Work's own.
sed -i 's/READS.filter((r) => ctx.auth.has(r.name === "email.recent" ? "email.read" : r.name === "calendar.upcoming" ? "calendar.read" : r.name))/READS.filter((r) => ctx.auth.has(`mywork.${r.name === "email.recent" ? "email.read" : r.name === "calendar.upcoming" ? "calendar.read" : r.name}`))/' modules/mywork/server/turn.ts
grep -q 'ctx.auth.has(`mywork.' modules/mywork/server/turn.ts
# The product styled the whole document; in Hub its styles apply inside the module's own subtree (.hub-mod-mywork).
node scripts/scope-css.mjs modules/mywork/src/styles.css hub-mod-mywork
# Evidence names a record by the module's own collection name ("tasks"), as the product always did: history migrated
# from the product and new records read the same, and the module's code that compares them keeps working. The
# module is implied by where the evidence is kept (mywork_actions).
sed -i 's/return { collection: collection.name, id, version: Number(stored!.__version), verified };/return { collection: collection.name.replace(\/^mywork_\/, ""), id, version: Number(stored!.__version), verified };/' modules/mywork/server/_ops.ts
grep -q 'collection.name.replace(/^mywork_/, "")' modules/mywork/server/_ops.ts
# The tests reach FeltKit's job queue by application name, which is now Hub's ("boundry-hub"). (The identity token
# My Work signs for connected agents keeps its issuer, "personalos": it is configured, not the application name.)
sed -i 's/\(listJobs\|executeJob\)("personalos"/\1("boundry-hub"/g' modules/mywork/tests/*.test.ts
# The design-foundation check reads the application's manifest and lockfile: Hub's, at the repository root.
sed -i 's|const root = join(import.meta.dirname, "..");|const root = join(import.meta.dirname, "..", "..", "..");|' modules/mywork/tests/design-foundation.test.ts
grep -q 'join(import.meta.dirname, "..", "..", "..")' modules/mywork/tests/design-foundation.test.ts
# Tests that build a principal by hand name the product's role for a person, "owner"; in Hub a person is a "member".
sed -i 's/roles: \["owner", "admin"\]/roles: ["member", "admin"]/g; s/roles: \["owner"\]/roles: ["member"]/g' modules/mywork/tests/*.test.ts
# A test that reaches the store directly names the collection by its stored name.
sed -i 's/handle("app").collection("actions")/handle("app").collection("mywork_actions")/' modules/mywork/tests/assistant.test.ts
# The identity-linking audit check selects records by function and collection name with patterns the port leaves
# alone (a regular expression and a comparison): name them as Hub stores them.
sed -i 's#/^(links|interactions):/#/^mywork_(links|interactions):/#; s/w.collection === "interactions"/w.collection === "mywork_interactions"/g' modules/mywork/tests/identity-linking.test.ts
grep -q '/^mywork_(links|interactions):/' modules/mywork/tests/identity-linking.test.ts
# Hub's addition, not the product's: AppPort Search as a third web search provider (integration appportsearch,
# its answer's reader, the web search need's alternatives, the not-configured message, the research test's list).
git apply scripts/mywork-appport-search.patch
