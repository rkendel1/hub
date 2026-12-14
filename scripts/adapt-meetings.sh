#!/usr/bin/env bash
# Hand adaptations of the Meetings module after scripts/port-module.mjs (recorded so the import stays reproducible).
set -euo pipefail
cd "$(dirname "$0")/.."
# The product's own AppPort/ui/1 publication case does not apply inside Hub (Hub is the navigation, and the module
# has no package.json of its own); the access cases in the same file (locate by id, org apps) stay.
python3 - <<'PY'
p = "modules/meetings/tests/navigation.test.ts"; t = open(p).read()
start = t.index('test("the publication is a valid AppPort/ui/1 contribution')
end = t.index('test("meetings_meetings:locate')
open(p, "w").write(t[:start] + t[end:])
PY
# In Hub, "/" is Today; the meetings list is /meetings (parse already treats /meetings alone as the list).
sed -i 's|^  return "/";$|  return "/meetings";|' modules/meetings/src/util.ts
grep -q 'return "/meetings";' modules/meetings/src/util.ts
# The product styled the whole document; in Hub its styles apply inside the module's own subtree (.hub-mod-meetings).
node scripts/scope-css.mjs modules/meetings/src/styles.css hub-mod-meetings
# A timeline entry ("<kind>:<text>") that the port tool took for a function name ("chat:" is also a module).
sed -i 's/"meetings_chat:hi all"/"chat:hi all"/' modules/meetings/tests/meetings.test.ts
grep -q '"chat:hi all"' modules/meetings/tests/meetings.test.ts
