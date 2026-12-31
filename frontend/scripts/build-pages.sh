#!/usr/bin/env bash
# Build the static Pages artifact from a committed frontend and an approved aggregate snapshot.
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 OUTPUT_DIRECTORY SUMMARY_JSON" >&2
  exit 2
fi

repo="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
output="$(realpath -m "$1")"
summary="$(realpath "$2")"
source_commit="$(git -C "$repo" rev-parse HEAD)"
source_tree="$(git -C "$repo" rev-parse 'HEAD^{tree}')"
if [[ -n "$(git -C "$repo" status --porcelain --untracked-files=all -- frontend)" ]]; then
  echo "Commit the frontend before building Pages." >&2
  exit 1
fi
if [[ -d "$output" && -n "$(find "$output" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
  echo "Choose an empty build output directory." >&2
  exit 1
fi

node -e 'const s = JSON.parse(require("fs").readFileSync(process.argv[1])); if (s.version !== 1 || !s.seasons?.length || !Array.isArray(s.runs) || !Array.isArray(s.sources)) throw Error("Invalid summary snapshot");' "$summary"
kbo_aggregates=0
if [[ -n "${PITCHFLOW_KBO_AGGREGATES:-}" ]]; then
  node "$repo/frontend/scripts/check-kbo-aggregates.mjs" "$PITCHFLOW_KBO_AGGREGATES"
  kbo_aggregates=1
fi
PAGES_BASE="${PAGES_BASE:-/pitchflow/}" VITE_KBO_AGGREGATES="$kbo_aggregates" VITE_DATA_MODE=snapshot npm --prefix "$repo/frontend" run build -- --outDir "$output"
mkdir "$output/third-party-licenses"
for package in react react-dom scheduler plotly.js-dist-min three jspdf; do
  cp "$repo/frontend/node_modules/$package/LICENSE" "$output/third-party-licenses/$package.txt"
done
if [[ -f "$repo/frontend/src/assets/fonts/S-CoreDream-LICENSE.txt" ]]; then
  cp "$repo/frontend/src/assets/fonts/S-CoreDream-LICENSE.txt" "$output/third-party-licenses/S-CoreDream.txt"
fi
if [[ -f "$repo/frontend/src/assets/fonts/SUIT-LICENSE.txt" ]]; then
  cp "$repo/frontend/src/assets/fonts/SUIT-LICENSE.txt" "$output/third-party-licenses/SUIT.txt"
fi
cp "$summary" "$output/summary.json"
if [[ "$kbo_aggregates" == 1 ]]; then
  cp -r -- "$PITCHFLOW_KBO_AGGREGATES" "$output/kbo-aggregates"
fi
if [[ -n "${PITCHFLOW_PUBLIC_REPLAY_CONFIG:-}" ]]; then
  node "$repo/frontend/scripts/publish-replay.mjs" "$PITCHFLOW_PUBLIC_REPLAY_CONFIG" "$output/public-replay.json"
fi
printf '{"version":1,"mode":"snapshot","source_commit":"%s","source_tree":"%s"}\n' \
  "$source_commit" "$source_tree" > "$output/build-info.json"
touch "$output/.nojekyll"
