#!/usr/bin/env bash
set -euo pipefail

snapshot=$(mktemp)
trap 'rm -f "$snapshot"' EXIT
rm -f "$snapshot"

if ! node tools/build_sim_initial.cjs data "$snapshot"; then
  echo "::warning::No verified enhancement material snapshot. The runtime calculator remains available."
fi
if ! node tools/build_cash_initial.cjs data "$snapshot"; then
  echo "::warning::No verified cash/pack snapshot. The runtime calculator remains available."
fi

python site/build.py --data data --out dist --sim-initial "$snapshot"
