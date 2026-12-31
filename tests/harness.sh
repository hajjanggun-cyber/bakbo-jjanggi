#!/bin/sh
# Run from the repository root. No deployment or live data access.
set -eu
case "${1:-core}" in
  plan|local)
    exec python -B tests/scope.py "$1"
    ;;
  core)
    python -B tests/test_scope.py
    npm test
    node --test tests/regression/*.test.mjs
    ;;
  viewer)
    python -B tests/browser/viewer.py
    ;;
  editor)
    python -B tests/browser/media.py
    ;;
  browser)
    export PYTHONDONTWRITEBYTECODE=1
    python -B tests/browser/test_visual.py
    python -B tests/browser/voice_levels.py
    python -B tests/browser/viewer.py
    python -B tests/browser/media.py
    ;;
  visual|screens)
    movie=--movie
    if [ "$1" = screens ]; then movie=; fi
    font=node_modules/pretendard/dist/web/static/woff2/Pretendard-Bold.woff2
    run=$(mktemp -d)
    trap 'rm -rf "$run"' EXIT
    if [ -n "${BAKBO_REFERENCE:-}" ]; then
      set -- --reference "$BAKBO_REFERENCE"
    else
      set -- --reference tests/visual-baselines/bf1e85d \
        --approved-hash b9a54f93be5b62227af250c158b6549d6be9443dcce7f56bc57b1d7f615fb183
    fi
    python -B tests/browser/visual.py "$@" --font "$font" \
      --out "${BAKBO_OUTPUT:-$run/result}" $movie
    ;;
  *) echo "Usage: sh tests/harness.sh plan|local|core|browser|viewer|editor|visual|screens" >&2; exit 2 ;;
esac
