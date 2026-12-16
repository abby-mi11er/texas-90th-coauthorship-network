#!/bin/bash
# Step 7: build the dashboard as a static site and make its paths relative.
#
#   pnpm build           -> out/  (Next.js static export)
#   then every "/_next/" and "/data/" path in out/ is rewritten to "./_next/" and "./data/",
#   so out/index.html works when served from any folder (a shared link, GitHub Pages,
#   or `python3 -m http.server` in the out folder's parent).
#
# Run from the project folder:  bash scripts/07_static_site.sh
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm build
find out -name '._*' -delete
# only text files that reference asset paths
find out -type f \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.txt' \) -print0 \
  | xargs -0 perl -pi -e 's#(["'"'"'(`])/_next/#$1./_next/#g; s#(["'"'"'(`])/data/#$1./data/#g; s#(["'"'"'(`])/favicon\.ico#$1./favicon.ico#g'
echo "absolute /_next/ paths left in out/: $(grep -rl '"/_next/' out | wc -l | tr -d ' ')"
echo "static site: $(pwd)/out"
