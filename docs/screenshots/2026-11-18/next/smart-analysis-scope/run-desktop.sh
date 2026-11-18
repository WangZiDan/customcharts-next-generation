#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/../../../../.."
export CC_BROWSER_CHROMIUM="${CC_BROWSER_CHROMIUM:-/usr/bin/chromium}"

npm run build
npm run test:ui -- smart-analysis.spec.mjs

shopt -s nullglob
evidence=$(mktemp -d .tmp/smart-analysis-desktop.XXXXXX)
for width in 1440 1366 375; do
  for stage in scoped-analysis saved-chart-preview; do
    captures=(.tmp/ui-test-results/*-chromium-"$width"/"$stage.png")
    if (( ${#captures[@]} != 1 )); then
      echo "Expected one $stage capture at $width px" >&2
      exit 1
    fi
    cp -- "${captures[0]}" "$evidence/$stage-$width.png"
  done
done
printf 'Six screenshots ready for review in %s/%s\n' "$PWD" "$evidence"
