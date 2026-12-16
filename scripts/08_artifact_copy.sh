#!/bin/bash
# Step 8: make a copy of the static site that a host refusing names starting with "_" will accept
# (the claude.ai artifact server): out/_next -> pub/nx, every reference rewritten, and the
# optional __next.*.txt navigation files left out (a single-page site does not need them).
# Run from the project folder after scripts/07_static_site.sh:  bash scripts/08_artifact_copy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf pub && mkdir pub
rsync -a --exclude '._*' --exclude '__next*' --exclude '_not-found*' --exclude '*.svg' --exclude '_buildManifest.js' --exclude '_ssgManifest.js' --exclude '_clientMiddlewareManifest.js' out/ pub/
mv pub/_next pub/nx
find pub -type f \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.txt' \) -print0 \
  | xargs -0 perl -pi -e 's#_next/static#nx/static#g; s#\./_next/#./nx/#g'
# (the second rule is the Turbopack loader's chunk base path, "./_next/")
echo "references to _next left: $(grep -rl '_next/static' pub | wc -l | tr -d ' ')"
echo "files starting with _ left: $(find pub -name '_*' | wc -l | tr -d ' ')"
find pub -type f | sed 's|^pub/||' | sort > pub_files.txt
echo "files: $(wc -l < pub_files.txt | tr -d ' ')"
