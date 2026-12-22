#!/usr/bin/env bash
# Runs every test suite against ../index.html in headless Chromium (Playwright).
# These use a STUB three.js (see harness.py), so they check logic, structure and
# state — not how the ribbon looks. Check visuals in a real browser.
set -u
cd "$(dirname "$0")"
status=0
for t in agent_test bg_test hist_test colors_test thickness_test shape_test extra; do
  echo "== $t"
  python3 "$t.py" 2>&1 | grep -v "^PASS" | tail -8 || true
  python3 "$t.py" >/dev/null 2>&1 || status=1
done
exit $status
