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
      set -- --reference "$BAKBO_REFERENCE"
    else
      set -- --reference tests/visual-baselines/303b4d8 \
        --approved-hash bd05c7ead9e1d8a882f03025464f4a3afec54e526f35ab46b9657a9090ecb61c
    fi
    python -B tests/browser/visual.py "$@" --font "$font" \
      --out "${BAKBO_OUTPUT:-$run/result}" --movie
    ;;
  *) echo "Usage: sh tests/harness.sh core|browser|visual" >&2; exit 2 ;;
esac
