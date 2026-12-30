#!/usr/bin/env bash
set -euo pipefail

snapshot=$(mktemp)
previous_sitemap=$(mktemp)
trap 'rm -f "$snapshot" "$previous_sitemap"' EXIT
rm -f "$snapshot"

# 매일 수집이 채워 두는 값이에요. 저장된 데이터에 아직 없을 때만(첫 배포) 여기서 계산해요.
python crawler/fg_index.py data --mark-quiet || echo "::warning::Rarely traded marks unavailable."

if ! node tools/build_sim_initial.cjs data "$snapshot"; then
  echo "::warning::No verified enhancement material snapshot. The runtime calculator remains available."
fi
if ! node tools/build_cash_initial.cjs data "$snapshot"; then
  echo "::warning::No verified cash/pack snapshot. The runtime calculator remains available."
fi

curl --fail --silent --show-error --retry 2 --max-time 20 https://fifagosu.com/sitemap.xml -o "$previous_sitemap"
python site/build.py --data data --out dist --sim-initial "$snapshot" --previous-sitemap "$previous_sitemap"
