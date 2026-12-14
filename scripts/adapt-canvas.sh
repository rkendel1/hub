#!/usr/bin/env bash
# Hand adaptations of the Canvas module after scripts/port-module.mjs (recorded here so the import stays reproducible).
set -euo pipefail
cd "$(dirname "$0")/.."
f=modules/canvas/components/discovery.ts
# FeltKit 0.6.6 types a component's request handler as returning nothing.
python3 - "$f" <<'PY'
import sys
p = sys.argv[1]; t = open(p).read()
t = t.replace('''          return response.end();
        }
        if (url.pathname === "/.well-known/collab-space")''', '''          response.end();
          return;
        }
        if (url.pathname === "/.well-known/collab-space")''')
t = t.replace('if (url.pathname.startsWith("/w/")) return await handleWorkspaceUrl(request, response, url);', 'if (url.pathname.startsWith("/w/")) { await handleWorkspaceUrl(request, response, url); return; }')
t = t.replace('        return await handleRest(request, response, url);', '        await handleRest(request, response, url);')
# Function names inside a regular expression (the import renames quoted names only).
t = t.replace('/^(objects|sessions|decisions|commitments):/.test(route.fn)', '/^canvas_(objects|sessions|decisions|commitments):/.test(route.fn)')
t = t.replace('? { etag: `"${value.revision}"` } : {};', '? { etag: `"${value.revision}"` } : ({} as Record<string, string>);')
open(p, "w").write(t)
PY
# The product's own AppPort/ui/1 navigation publication does not apply inside Hub (Hub is the navigation).
rm -f modules/canvas/tests/navigation.test.ts
