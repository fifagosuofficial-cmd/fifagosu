#!/usr/bin/env bash
set -euo pipefail

snapshot=$(mktemp)
previous_sitemap=$(mktemp)
trap 'rm -f "$snapshot" "$previous_sitemap"' EXIT
rm -f "$snapshot"

if ! node tools/build_sim_initial.cjs data "$snapshot"; then
  echo "::warning::No verified enhancement material snapshot. The runtime calculator remains available."
fi
if ! node tools/build_cash_initial.cjs data "$snapshot"; then
  echo "::warning::No verified cash/pack snapshot. The runtime calculator remains available."
fi

curl --fail --silent --show-error --retry 2 --max-time 20 https://fifagosu.com/sitemap.xml -o "$previous_sitemap"
python site/build.py --data data --out dist --sim-initial "$snapshot" --previous-sitemap "$previous_sitemap"
