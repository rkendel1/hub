#!/usr/bin/env bash
# Run every module's own test suite inside Hub's single application, one file at a time, and summarize.
# usage: scripts/test-modules.sh [module ...] (default: every module) ; logs in test-results/modules/
set -uo pipefail
cd "$(dirname "$0")/.."
out=test-results/modules; mkdir -p "$out"
mods=("$@"); [ ${#mods[@]} -eq 0 ] && mods=($(ls modules))
total_pass=0; total_fail=0
for m in "${mods[@]}"; do
  for f in modules/$m/tests/*.test.ts; do
    [ -e "$f" ] || continue
    n="$m-$(basename "$f" .test.ts)"
    timeout "${TEST_TIMEOUT:-300}" node --import tsx --test "$f" > "$out/$n.log" 2>&1; code=$?
    p=$(grep -oE '^ℹ pass [0-9]+' "$out/$n.log" | grep -oE '[0-9]+$' || echo 0); fl=$(grep -oE '^ℹ fail [0-9]+' "$out/$n.log" | grep -oE '[0-9]+$' || echo 0)
    total_pass=$((total_pass + ${p:-0})); total_fail=$((total_fail + ${fl:-0}))
    echo "$n exit=$code pass=${p:-0} fail=${fl:-0}"
  done
done
echo "TOTAL pass=$total_pass fail=$total_fail"
