#!/bin/sh
# Run from the repository root. No deployment or live data access.
set -eu
case "${1:-core}" in
  core)
    npm test
    node --test tests/regression/*.test.mjs
    ;;
  browser)
    export PYTHONDONTWRITEBYTECODE=1
    python -B tests/browser/test_visual.py
    python -B tests/browser/viewer.py
    python -B tests/browser/media.py
    ;;
  visual)
    font=node_modules/pretendard/dist/web/static/woff2/Pretendard-Bold.woff2
    run=$(mktemp -d)
    trap 'rm -rf "$run"' EXIT
    if [ -n "${BAKBO_REFERENCE:-}" ]; then
      reference=$BAKBO_REFERENCE
      echo "Comparing against supplied reference"
    else
      echo "Repeatability only: comparing two renders of the same revision"
      reference=$run/candidate
      python -B tests/browser/visual.py --candidate --font "$font" --out "$reference"
    fi
    python -B tests/browser/visual.py --reference "$reference" --font "$font" \
      --out "${BAKBO_OUTPUT:-$run/repeat}" --movie
    ;;
  *) echo "Usage: sh tests/harness.sh core|browser|visual" >&2; exit 2 ;;
esac
