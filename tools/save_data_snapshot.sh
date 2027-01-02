
#!/usr/bin/env bash
# Overlay each collector's own output onto the current snapshot.
set -euo pipefail
kind=$1
source_dir=$PWD/data
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
remote="https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY.git"

for attempt in 1 2 3; do
  cd "$GITHUB_WORKSPACE"
  previous=$(git ls-remote --heads origin data | cut -f1)
  if [[ -n "$previous" ]]; then
    git fetch -q --depth=1 origin "$previous"
  fi
  mkdir "$temp/$attempt"
  cd "$temp/$attempt"
  git init -qb data
  git config user.name fifagosu-bot
  git config user.email fifagosu-bot@users.noreply.github.com
  if [[ "$kind" == "prob" ]]; then
    # Probability collector: replace only data/prob on top of the latest snapshot.
    if [[ -n "$previous" ]]; then git -C "$GITHUB_WORKSPACE" archive "$previous" data | tar -x; fi
    # Merge entry by entry so a concurrent collector's newer entries are never lost.
    mkdir -p data/prob
    if [[ -f data/prob/store.json ]]; then
      node "$GITHUB_WORKSPACE/tools/prob_store.cjs" combine data/prob/store.json "$source_dir/prob/store.json" data/prob/store.json
    else
      cp "$source_dir/prob/store.json" data/prob/store.json
    fi
  elif [[ "$kind" == "news" && -n "$previous" ]]; then
    git -C "$GITHUB_WORKSPACE" archive "$previous" data | tar -x
    mkdir -p data/news data/diag
    cp -r "$source_dir/news/." data/news/
    cp -r "$source_dir/diag/." data/diag/
  elif [[ "$kind" == "managers" && -n "$previous" ]]; then
    git -C "$GITHUB_WORKSPACE" archive "$previous" data | tar -x
    mkdir -p data/manager
    cp -r "$source_dir/manager/." data/manager/
  elif [[ "$kind" == "bootstrap" && -n "$previous" ]]; then
    git -C "$GITHUB_WORKSPACE" archive "$previous" data | tar -x
    mkdir -p data/news
    copied=false
    for file in news/calendar.json meta-lab-samples.json meta-lab-manager-traits.json; do
      if [[ ! -f "data/$file" && -f "$source_dir/$file" ]]; then
        cp "$source_dir/$file" "data/$file"
        copied=true
      fi
    done
    if ! grep -q '"version":4' data/meta-lab-samples.json 2>/dev/null &&
      grep -q '"version":4' "$source_dir/meta-lab-samples.json" 2>/dev/null; then
      cp "$source_dir/meta-lab-samples.json" data/meta-lab-samples.json
      copied=true
    fi
    if ! grep -q '"version":2' data/meta-lab-manager-traits.json 2>/dev/null &&
      grep -q '"version":2' "$source_dir/meta-lab-manager-traits.json" 2>/dev/null; then
      cp "$source_dir/meta-lab-manager-traits.json" data/meta-lab-manager-traits.json
      copied=true
    fi
    [[ "$copied" == true ]] || exit 0
  else
    cp -r "$source_dir" data
    if [[ -n "$previous" ]] && git -C "$GITHUB_WORKSPACE" cat-file -e "$previous:data/news"; then
      git -C "$GITHUB_WORKSPACE" archive "$previous" data/news | tar -x
    fi
    # 감독모드 랭커 자료는 따로 모으는 작업의 것이라, 오래 걸리는 수집이 옛 자료로 되돌리지 않게 해요.
    if [[ -n "$previous" ]] && git -C "$GITHUB_WORKSPACE" cat-file -e "$previous:data/manager" 2>/dev/null; then
      rm -rf data/manager
      git -C "$GITHUB_WORKSPACE" archive "$previous" data/manager | tar -x
    fi
    # The probability store is owned by its collector; a long crawl must not roll it back.
    if [[ -n "$previous" ]] && git -C "$GITHUB_WORKSPACE" cat-file -e "$previous:data/prob"; then
      rm -rf data/prob
      git -C "$GITHUB_WORKSPACE" archive "$previous" data/prob | tar -x
    fi
  fi
  git add data
  git commit -qm "$kind $(date -u +%Y-%m-%dT%H:%MZ)"
  if git push -q --force-with-lease="refs/heads/data:$previous" "$remote" data; then
    exit 0
  fi
done
exit 1
